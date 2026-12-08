import assert from 'node:assert/strict'
import { crmCourseKey, crmCourseLabel, crmCourseOptions } from '../src/lib/crmCourses.ts'

assert.deepEqual(crmCourseOptions(['Direito','DIREITO',' direito ',null,'','Psicologia','PSICOLOGIA']),['DIREITO','PSICOLOGIA'])
assert.deepEqual(crmCourseOptions(['farmacia','Farmácia','FARMA\u0301CIA']),['FARMÁCIA'])
assert.equal(crmCourseLabel('  educação\u00a0  física  '),'EDUCAÇÃO FÍSICA')
assert.equal(crmCourseLabel('Bacharelado em Inteligência Artificial'),'INTELIGÊNCIA ARTIFICIAL')
assert.equal(crmCourseKey('Inteligencia Artificial'),crmCourseKey('BACHARELADO EM INTELIGÊNCIA ARTIFICIAL'))
assert.equal(crmCourseLabel('Curso Experimental'),'CURSO EXPERIMENTAL','Do not discard courses outside the current offering catalog')
assert.equal(crmCourseLabel(null),'');assert.equal(crmCourseKey(undefined),'')
assert.notEqual(crmCourseKey('Enfermagem'),crmCourseKey('Enfermagem Veterinária'))
assert.notEqual(crmCourseKey('Sistemas de Informação'),crmCourseKey('Análise e Desenvolvimento de Sistemas'))
const rows=['Direito','DIREITO','direito','  Direito  ','Psicologia'],before=structuredClone(rows)
const selected=crmCourseKey(crmCourseOptions(rows)[0])
assert.equal(rows.filter(value=>crmCourseKey(value)===selected).length,4)
assert.deepEqual(rows,before,'Formatting/filtering cannot mutate source values')
console.log('PASS: uppercase course labels, canonical accents/known aliases, stable deduplication, all case/space variants match one filter, unknown courses retained and sources unchanged.')
