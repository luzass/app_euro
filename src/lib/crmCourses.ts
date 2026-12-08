import { courseOfferings20271, offeringCourseKey, offeringCourseLabel } from './courseOfferings.ts'

const uppercase = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleUpperCase('pt-BR')
const labels = new Map(courseOfferings20271.map(({ curso }) => [offeringCourseKey(curso), uppercase(offeringCourseLabel(curso))]))
const accents = (value: string) => (value.normalize('NFD').match(/[\u0300-\u036f]/g) ?? []).length

export const crmCourseKey = (value?: string | null) => offeringCourseKey(value ?? '')
export function crmCourseLabel(value?: string | null) {
  return labels.get(crmCourseKey(value)) ?? uppercase(value ?? '')
}
export function crmCourseOptions(values: Array<string | null | undefined>) {
  const unique = new Map<string, string>()
  for (const value of values) {
    const key = crmCourseKey(value), label = crmCourseLabel(value)
    if (!key) continue
    const previous = unique.get(key)
    if (!previous || accents(label) > accents(previous)
      || accents(label) === accents(previous) && label.localeCompare(previous, 'pt-BR') < 0) unique.set(key, label)
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}
