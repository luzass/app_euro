import assert from 'node:assert/strict'
import { handleWeeklyRequest } from '../supabase/functions/weekly-intelligence/handler.bundle.js'
import { weeklySource,weeklyReport,diagnosis,reportId } from './weekly-fixture.mjs'
let user='lucasctdebritto@gmail.com', stored=null, providerCalls=0, capturedCalls=0, inProgress=false, providerMode='ok', clock=0, preparationMs=0, failRpc=''
const env={OPENAI_API_KEY:'server-test-secret',OPENAI_MODEL:'test-model'}
let sent
const client={auth:{getUser:async()=>({data:{user:{id:'u1',email:user}},error:null})},rpc:async(name,args)=>{
 if(name===failRpc)return {data:null,error:{code:'PGRST102',message:'Empty or invalid json'}}
 switch(name){
  case 'weekly_get':return {data:stored,error:null}
  case 'weekly_collect':capturedCalls++;return {data:weeklySource(),error:null}
  case 'weekly_snapshot_save':stored={...weeklyReport(),id:args.p_id,snapshot:args.p_snapshot};return {data:stored,error:null}
  case 'weekly_ai_claim':if(stored.analysis)return {data:{already_done:true,report:stored},error:null};if(inProgress)return {data:null,error:{code:'PT409',message:'busy'}};inProgress=true;clock+=preparationMs;return {data:{already_done:false,report:stored,actions:[]},error:null}
  case 'weekly_ai_finish':inProgress=false;stored={...stored,analysis:args.p_analysis,model:args.p_model,last_error:args.p_error};return {data:null,error:null}
  default:throw new Error(name)
 }
}}
const deps={client:()=>client,env:key=>env[key],now:()=>clock,fetch:async(url,options)=>{
 assert.equal(url,'https://api.openai.com/v1/responses');providerCalls++;sent=JSON.parse(options.body)
 assert.equal(options.headers.Authorization,'Bearer server-test-secret')
 assert.ok(options.signal instanceof AbortSignal)
 if(providerMode==='timeout')throw new DOMException('Signal timed out','TimeoutError')
 if(providerMode==='body-timeout')return {ok:true,json:async()=>{throw new DOMException('Signal timed out','TimeoutError')}}
 if(providerMode==='429')return new Response('{}',{status:429})
 const facts=JSON.parse(sent.input).facts
 const reference=key=>facts.find(fact=>fact.key===key)?.evidence_id
 const output=diagnosis()
 for(const finding of output.findings)finding.evidence=finding.evidence.map(reference)
 for(const suggestion of output.suggestions){suggestion.evidence=suggestion.evidence.map(reference);suggestion.metric_key=reference(suggestion.metric_key)}
 assert.equal(sent.text.format.schema.$defs.factReference.enum.includes(output.findings[0].evidence[0]),true)
 if(providerMode==='invalid')output.suggestions[0].metric_key='F9999'
 return new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(output)}]}]}),{status:200})
}}
const request=(body,origin='http://localhost:5195')=>new Request('https://example.test/functions/v1/weekly-intelligence',{method:'POST',headers:{Authorization:'Bearer user-token',Origin:origin},body:JSON.stringify(body)})
const call=body=>handleWeeklyRequest(request(body),deps)
assert.equal((await handleWeeklyRequest(request({action:'capture',id:reportId,cutoff:'2026-11-25'},'https://evil.test'),deps)).status,403)
user='diego.eger@unieuro.edu.br';assert.equal((await call({action:'capture',id:reportId,cutoff:'2026-11-25'})).status,403)
assert.equal(capturedCalls,0)
user='lucasctdebritto@gmail.com'
failRpc='weekly_snapshot_save'
const brokenCapture=await call({action:'capture',id:reportId,cutoff:'2026-11-25'})
const brokenBody=await brokenCapture.json()
assert.equal(brokenCapture.status,400)
assert.ok(brokenBody.error.includes('weekly_snapshot_save'))
assert.ok(brokenBody.error.includes('PGRST102'))
assert.ok(brokenBody.error.includes('Nenhuma chamada à OpenAI'))
assert.equal(providerCalls,0)
failRpc='';capturedCalls=0
assert.equal((await call({action:'capture',id:reportId,cutoff:'2026-11-25'})).status,200)
assert.equal((await call({action:'capture',id:reportId,cutoff:'2026-11-25'})).status,200)
assert.equal(capturedCalls,1);assert.equal(providerCalls,0)
assert.equal((await call({action:'generate',id:reportId,include_notes:false,reviewed:false})).status,400)
delete env.OPENAI_API_KEY;assert.equal((await call({action:'generate',id:reportId,include_notes:false,reviewed:true})).status,503)
env.OPENAI_API_KEY='server-test-secret'
assert.equal((await call({action:'generate',id:reportId,include_notes:false,reviewed:true})).status,200)
assert.equal(sent.store,false);assert.equal(sent.text.format.strict,true)
assert.equal(sent.reasoning,undefined,'Do not send reasoning options to an unknown model')
assert.equal(JSON.parse(sent.input).notes.length,0)
assert.equal(sent.instructions.includes('Ana Teste'),false)
for (const direction of ['estrategista de captacao e vendas consultivas', 'Pelo menos 80%', 'RECUPERACAO DE CONVERSAS', 'Em Direito', 'Em Odontologia', 'Mensagem inicial sugerida:', 'respondentes/contatados', 'nao pesquisa a internet em tempo real', 'template aprovado', 'SPIN Selling', 'perguntas calibradas', 'Metodo:', 'nao atribuir automaticamente a falha do vendedor', 'Nao alegue experiencia pessoal', 'nao calcular CAC, LTV']) {
 assert.ok(sent.instructions.includes(direction), `Missing commercial guidance: ${direction}`)
}
assert.ok(sent.instructions.includes('ausencia de registro'))
for(const costRule of ['CUSTO E CATEGORIA DO WHATSAPP','provavelmente marketing','conteudo misto continua marketing','NAO comprovam janela aberta','Nao presumir atendimento ou utility gratuito','Custo nao estimado: faltam tarifas e taxas confirmadas','Janela e categoria:','Custo:','menor custo por resposta util e matricula','mensagens efetivamente tarifadas','conforme o contrato','denominador zero ou custo desconhecido','medicao manual proposta']) {
 assert.ok(sent.instructions.includes(costRule),`Missing template cost rule: ${costRule}`)
}
assert.equal(JSON.stringify(stored).includes('server-test-secret'),false)
assert.equal((await call({action:'generate',id:reportId,include_notes:true,reviewed:true})).status,200)
assert.equal(providerCalls,1,'Existing analysis must not trigger another paid call')
stored={...stored,analysis:null};providerMode='invalid'
assert.equal((await call({action:'generate',id:reportId,include_notes:true,reviewed:true})).status,400)
assert.equal(stored.analysis,null)
assert.ok(stored.last_error.includes('sugestão 1'))
assert.ok(stored.last_error.includes('pode ter cobrança'))
assert.equal(inProgress,false)
assert.equal(sent.input.includes('ana@example.test'),false)
providerMode='429'
const limited=await call({action:'generate',id:reportId,include_notes:false,reviewed:true})
assert.equal(limited.status,400)
assert.ok((await limited.json()).error.includes('limites'))
assert.equal(inProgress,false)
for(const model of ['gpt-6.1-sol','gpt-6.1-sol-2026-09-29','gpt-5.4']) {
 stored={...stored,analysis:null};providerMode='ok';env.OPENAI_MODEL=model
 assert.equal((await call({action:'generate',id:reportId,include_notes:false,reviewed:true})).status,200)
 assert.equal(sent.reasoning.effort,'low')
 assert.equal(sent.store,false)
}
for(const mode of ['timeout','body-timeout']) {
 stored={...stored,analysis:null};providerMode=mode
 const before=providerCalls
 const response=await call({action:'generate',id:reportId,include_notes:false,reviewed:true})
 const body=await response.json()
 assert.equal(response.status,504)
 assert.equal(body.provider_called,true)
 assert.ok(body.error.includes('130 segundos'))
 assert.ok(body.error.includes('pode ter cobrança'))
 assert.equal(body.error.includes('Signal timed out'),false)
 assert.equal(providerCalls,before+1,'Timeouts must not automatically retry a paid request')
 assert.equal(stored.analysis,null)
 assert.ok(stored.last_error.includes('130 segundos'))
 assert.equal(inProgress,false,'Timeout must finalize the attempt and release its claim')
}
providerMode='ok';preparationMs=121000
const beforeSlow=providerCalls
const slow=await call({action:'generate',id:reportId,include_notes:false,reviewed:true})
assert.equal(slow.status,400)
assert.equal((await slow.json()).provider_called,false)
assert.equal(providerCalls,beforeSlow,'Do not start a paid call after exhausting the request budget')
assert.equal(inProgress,false)
preparationMs=0
assert.equal((await call({action:'generate',id:reportId,include_notes:false,reviewed:true})).status,200,'The preserved snapshot can be used after a failed attempt')
console.log('PASS: private access, CORS, capture without AI, idempotency, evidence validation, commercial guidance, GPT-6.1 low reasoning, request budget, header/body timeouts, claim cleanup and no automatic paid retries.')
