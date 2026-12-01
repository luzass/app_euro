import assert from 'node:assert/strict'
import {weeklyActionsForWeek,weeklyPriorActions,weeklyAIInput} from '../supabase/functions/_shared/weeklyIntelligence.ts'
import {weeklyReport} from './weekly-fixture.mjs'
const week='2026-11-30',report=weeklyReport()
const action=(id,extra={})=>({id,report_id:'other-report',suggestion_index:null,week_start:'2026-09-28',title:'Retomar conversa',hypothesis:'Apoio contextual',audience:'Interesse confirmado',plan:'Ajudar a esclarecer a duvida',owner_id:null,due_date:'2026-10-02',metric_key:'crm/sem_registro_3d',baseline:2,target:null,status:'planejada',execution:'',review:'',outcome:'pendente',version:1,updated_at:'2026-11-20T12:00:00Z',...extra})
const actions=[action('old-open'),action('old-ongoing',{status:'andamento'}),action('old-unreviewed',{status:'concluida',execution:'Feito'}),action('old-closed',{status:'concluida',outcome:'inconclusivo'}),action('old-cancelled',{status:'cancelada'}),action('current',{week_start:week,due_date:'2026-12-04'}),action('future',{week_start:'2026-12-07',due_date:'2026-12-08'}),action('same-report',{report_id:report.id,week_start:week})]
const original=JSON.stringify(actions)
assert.deepEqual(weeklyActionsForWeek(actions,week).map(a=>a.id),['old-ongoing','old-open','same-report','current'])
assert.ok(weeklyActionsForWeek(actions,week,true).some(a=>a.id==='old-unreviewed'))
assert.equal(weeklyActionsForWeek(actions,week,true).some(a=>['old-closed','old-cancelled','future'].includes(a.id)),false)
const prior=weeklyPriorActions(actions,week,report.id)
assert.deepEqual(prior.map(a=>a.id),['old-ongoing','old-open','current','old-unreviewed'])
const input=weeklyAIInput(report.snapshot,prior,false,week)
assert.equal(input.previous_actions[0].pending_from_previous_week,true)
assert.equal(input.previous_actions.find(a=>a.week===week).pending_from_previous_week,false)
assert.equal(input.previous_actions[0].due_date,'2026-10-02')
assert.equal(input.previous_actions_omitted,0)
const many=Array.from({length:40},(_,i)=>action(`pending-${i}`))
const limited=weeklyAIInput(report.snapshot,weeklyPriorActions(many,week,report.id),false,week)
assert.equal(limited.previous_actions.length,30)
assert.equal(limited.previous_actions_total,40)
assert.equal(limited.previous_actions_omitted,10)
assert.equal(JSON.stringify(actions),original,'Carryover must not move, copy or complete stored tasks')
console.log('PASS: old pending actions remain visible; unresolved outcomes enter review; future/cancelled/reviewed actions excluded; original week/baseline/status preserved; AI limits disclosed.')
