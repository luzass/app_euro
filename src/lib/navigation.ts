import {
  BarChart3,
  type LucideIcon,
  History,
  LayoutDashboard,
  Target,
  UserRoundPlus,
  Gauge,
  Kanban,
  ChartNoAxesCombined,
  CalendarRange,
  BrainCircuit,
  Send,
} from 'lucide-react'
import type { Profile, Role } from './types'
import { eventAccessEmails } from './eventos.ts'
import { disparosEmails } from './disparos.ts'
import { weeklyOwnerEmail } from '../../supabase/functions/_shared/weeklyAccess.ts'

export interface NavItem {
  title: string
  path: string
  icon: LucideIcon
  allowedRoles: Role[]
  allowedEmails?: string[]
}

export const navItems: NavItem[] = [
  {
    title: 'Tráfego Pago - Spike',
    path: '/app/spike',
    icon: BarChart3,
    allowedRoles: ['admin', 'reitoria', 'spike'],
  },
  {
    title: 'Dashboard - Funil',
    path: '/app/dashboard-funil',
    icon: LayoutDashboard,
    allowedRoles: [
      'admin',
      'reitoria',
      'coordenador',
      'captacao',
      'captacao_gerente',
      'funcionario',
    ],
  },
  {
    title: 'Dashboard - Histórico',
    path: '/app/dashboard-historico',
    icon: History,
    allowedRoles: [
      'admin',
      'reitoria',
      'coordenador',
      'captacao',
      'captacao_gerente',
      'funcionario',
    ],
  },
  {
    title: 'Painel Executivo',
    path: '/app/painel-executivo',
    icon: Gauge,
    allowedRoles: ['admin', 'reitoria', 'coordenador', 'captacao', 'captacao_gerente', 'funcionario'],
  },
  {
    title: 'Painel de Captação',
    path: '/app/painel-captacao',
    icon: Target,
    allowedRoles: ['admin', 'reitoria', 'captacao', 'captacao_gerente', 'funcionario'],
  },
  {
    title: 'CRM - Kanban',
    path: '/app/crm',
    icon: Kanban,
    allowedRoles: ['admin', 'reitoria', 'captacao', 'captacao_gerente', 'funcionario'],
  },
  {
    title: 'Gestão do CRM',
    path: '/app/gestao-crm',
    icon: ChartNoAxesCombined,
    allowedRoles: ['admin', 'reitoria', 'captacao_gerente'],
  },
  {
    title: 'Eventos de Captação',
    path: '/app/eventos',
    icon: CalendarRange,
    allowedRoles: ['admin', 'captacao_gerente'],
    allowedEmails: eventAccessEmails,
  },
  {
    title: 'Disparos e Resultados',
    path: '/app/disparos',
    icon: Send,
    allowedRoles: ['admin', 'captacao_gerente'],
    allowedEmails: disparosEmails,
  },
  {
    title: 'Inteligência Semanal',
    path: '/app/inteligencia-semanal',
    icon: BrainCircuit,
    allowedRoles: ['admin'],
    allowedEmails: [weeklyOwnerEmail],
  },
  {
    title: 'Adicionar colaboradores',
    path: '/app/criar-usuario',
    icon: UserRoundPlus,
    allowedRoles: ['admin'],
  },
]

export function getDefaultRoute(role?: Role | null) {
  if (role === 'reitoria') return '/app/painel-executivo'
  if (role === 'spike') {
    return '/app/spike'
  }

  if (role === 'captacao' || role === 'captacao_gerente' || role === 'funcionario') {
    return '/app/painel-captacao'
  }

  return '/app/dashboard-funil'
}

export function getDefaultRouteForProfile(profile?: Profile | null) {
  return getDefaultRoute(profile?.role)
}

export function getAllowedNavItems(role?: Role | null, email?: string | null) {
  if (!role) {
    return []
  }

  return navItems.filter((item) => item.allowedRoles.includes(role)
    && (!item.allowedEmails || item.allowedEmails.includes(email?.trim().toLowerCase() ?? '')))
}

export function canAccessPath(pathname: string, role?: Role | null, email?: string | null) {
  if (!role) {
    return false
  }

  const matchingRoute = navItems.find((item) => pathname.startsWith(item.path))
  return matchingRoute ? matchingRoute.allowedRoles.includes(role)
    && (!matchingRoute.allowedEmails || matchingRoute.allowedEmails.includes(email?.trim().toLowerCase() ?? '')) : true
}

export function getPageTitle(pathname: string) {
  const matchingRoute = navItems.find((item) => pathname.startsWith(item.path))
  return matchingRoute?.title ?? 'Dashboard'
}
