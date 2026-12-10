import assert from 'node:assert/strict'
import { crmFixture } from './test-crm-kanban.mjs'
import { crmCadence, crmCadenceKey, crmCadenceContext, crmPauseKey, crmReminders } from '../src/lib/crmWorkflow.ts'
import { crmProcessStages, crmProcessStage, crmJourneyMovePreview, crmInteractionLevel, crmInteractionMarker, isCrmPartialIntake, crmCardPalette } from '../src/lib/crmJourney.ts'
const c = { ...crmFixture()[0], has_inscription: false, last_interaction_at: null }
const luminance = hex => {
  const channels = hex.slice(1).match(/../g).map(value => parseInt(value,16)/255).map(value => value <= .04045 ? value/12.92 : ((value+.055)/1.055)**2.4)
  return channels[0]*.2126 + channels[1]*.7152 + channels[2]*.0722
}
for (const level of ['abordagem','negociacao','fechamento',null]) {
  const palette = crmCardPalette({ ...c, ...(level === null ? { official_enrollment:true } : { current_data:{ interaction_level:level } }) })
  for (const key of ['ink','muted','alert']) {
    const a = luminance(palette[key]), b = luminance(palette.background)
    assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05) >= 4.5, `${level}/${key}: readable full-card text`)
  }
}
assert.equal(crmInteractionLevel(c).id, 'abordagem')
assert.equal(crmInteractionLevel(c).defaulted, true)
assert.equal(crmCadenceContext(c).stage, 'primeiro_contato', 'Default color does not restart or rewrite a legacy cadence')
assert.equal(crmInteractionLevel({ ...c, stage: 'negociacao' }).id, 'negociacao')
assert.equal(crmInteractionLevel({ ...c, stage: 'fechamento' }).id, 'fechamento')
assert.equal(crmInteractionLevel({ ...c, official_enrollment: true }), undefined, 'Do not invent an interaction level for completed contacts')
const intake = { nome: 'Pessoa de Teste', email: 'teste@example.test', telefone: '61999990000' }
assert.equal(isCrmPartialIntake(intake, ''), true)
assert.equal(isCrmPartialIntake({ ...intake, curso: '', estado: null }, ''), true)
assert.equal(isCrmPartialIntake({ ...intake, curso: 'Direito' }, ''), false, 'ONLY the three fields qualify a new partial intake')
assert.equal(isCrmPartialIntake({ ...intake, observacao: 'Outra informação' }, ''), false)
assert.equal(isCrmPartialIntake(intake, '00000000001'), false, 'LP contact with CPF is not classified as partial')
assert.equal(isCrmPartialIntake({ ...intake, email: '' }, ''), false)
assert.equal(isCrmPartialIntake({ ...intake, nome: ' ' }, ''), false)
assert.equal(isCrmPartialIntake({ ...intake, telefone: '123' }, ''), false)
assert.deepEqual(crmProcessStages.map(stage => stage.id), ['leads_spike','inscrito_parcial','inscrito','em_avaliacao','pre_matriculado','matriculado'])
assert.equal(crmProcessStage(c), 'leads_spike')
assert.equal(crmProcessStage({ ...c, stage: 'negociacao' }), 'leads_spike')
assert.equal(crmProcessStage({ ...c, has_inscription: true }), 'inscrito')
assert.equal(crmProcessStage({ ...c, stage: 'vestibular', has_inscription: true }), 'em_avaliacao')
assert.equal(crmProcessStage({ ...c, stage: 'aguardando_matricula', has_inscription: true }), 'pre_matriculado')
const partial = { ...c, current_data: { ...c.current_data, process_stage: 'inscrito_parcial' } }
assert.equal(crmProcessStage(partial), 'inscrito_parcial')
assert.equal(crmProcessStage({ ...partial, has_inscription: true }), 'inscrito', 'Confirmed inscription supersedes partial registration')
assert.equal(crmProcessStage({ ...partial, official_enrollment: true }), 'matriculado')
assert.notEqual(crmProcessStage({ ...c, current_data: { process_stage: 'matriculado' } }), 'matriculado', 'Manual status cannot confirm official enrollment')
const source = [c], copy = structuredClone(source)
const moved = crmJourneyMovePreview(source, c.id, 'stage:inscrito_parcial', false)[0]
assert.equal(crmProcessStage(moved), 'inscrito_parcial')
assert.equal(moved.stage, c.stage)
assert.equal(moved.stage_entered_at, c.stage_entered_at)
assert.deepEqual(crmCadence(moved), crmCadence(c), 'Process movement preserves existing cadence, completed steps and anchor')
assert.deepEqual(source, copy)
assert.equal(crmJourneyMovePreview(source, c.id, 'stage:matriculado', false), source)
assert.equal(crmJourneyMovePreview([{ ...c, official_enrollment: true }], c.id, 'stage:leads_spike', false)[0].official_enrollment, true)
assert.equal(crmJourneyMovePreview([{ ...c, archived: true }], c.id, 'stage:inscrito', false)[0].current_data.process_stage, undefined)
for (const [level, days] of [['abordagem',[0,2,5]],['negociacao',[0,1,5]],['fechamento',[0]]]) {
  const contact = { ...partial, current_data: { ...partial.current_data, interaction_level: level, interaction_entered_at: '2026-12-10T12:00:00Z' } }
  assert.deepEqual(crmCadence(contact).map(task => task.day), days)
  assert.equal(crmCadenceContext(contact).stage, level)
  assert.equal(crmInteractionLevel(contact).id, level)
  assert.ok(crmCadenceKey(contact, 'N1').startsWith('cadence:' + level + ':'))
  assert.ok(crmPauseKey(contact).startsWith('cadence-paused:' + level + ':'))
  assert.deepEqual(crmCadence(crmJourneyMovePreview([contact], contact.id, 'stage:pre_matriculado', false)[0]), crmCadence(contact))
}
assert.equal(crmInteractionMarker(c, Date.now()).label, 'Sem interação')
assert.equal(crmInteractionMarker({ ...c, current_data: { interaction_status: 'invalid' } }, Date.now()).label, 'Contato inválido')
assert.equal(crmInteractionMarker({ ...c, current_data: { interaction_status: 'stopped' } }, Date.now()).label, 'Parou de responder')
assert.equal(crmInteractionMarker({ ...c, official_enrollment: true }, Date.now()), null)
assert.equal(crmInteractionMarker({ ...c, loss_data: {} }, Date.now()), null)
assert.ok(crmReminders([moved], Date.parse('2026-12-10T12:00:00Z')).length > 0)
console.log('PASS: process/interaction separated, official/partial precedence, immutable drag, cadence preservation and D+0/2/5 vs D+0/1/5, independent interaction markers.')
