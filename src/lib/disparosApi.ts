import { supabase } from './supabase'
import type { DisparoBase, DisparoDashboard, DisparoImportRow, DisparoRecipient } from './disparos'
async function rpc<T>(name: string, args: Record<string,unknown>) {
  if (!supabase) throw new Error('Supabase não configurado.')
  const {data,error} = await supabase.rpc(name,args)
  if (error) {
    if (['PGRST202','42883','42P01'].includes(error.code)) throw new Error('Execute o SQL disparos_captacao.sql no Supabase para liberar esta área.')
    if (error.code==='42501') throw new Error('Área restrita a Lucas Britto e Diego.')
    throw new Error(error.message)
  }
  return data as T
}
export const loadDisparos = (period: string, days: number, cut: string, campaign: string | null, page: number, search='') => rpc<DisparoDashboard>('disparos_relatorio',{p_periodo:period,p_dias:days,p_corte:cut,p_campanha:campaign,p_pagina:page,p_busca:search})
export const createDisparo = (nome: string, periodo: string, canal: string) => rpc<string>('disparos_criar',{p_nome:nome,p_periodo:periodo,p_canal:canal})
export const openDisparoBase=(period:string)=>rpc<string>('disparos_base_abrir',{p_periodo:period})
export const loadDisparoBase=(period:string,page:number,search='')=>rpc<DisparoBase>('disparos_base_listar',{p_periodo:period,p_pagina:page,p_busca:search})
export async function importDisparo(campaign: string, key: string, file: string, rows: DisparoImportRow[], onProgress: (value: number)=>void) {
  let count=0
  for(let i=0;i<rows.length;i+=250) {
    const result=await rpc<{processados:number}>('disparos_importar',{p_campanha:campaign,p_chave:key,p_arquivo:file,p_linhas:rows.slice(i,i+250)})
    count+=result.processados;onProgress(Math.min(i+250,rows.length))
  }
  return count
}
export const saveDisparoRecipient = (row: Pick<DisparoRecipient,'id'|'campanha_id'|'cpf'|'mensagem'|'versao'|'status'|'grupo'|'enviado_em'|'entregue'|'lido'|'respondeu'|'atualizado_em'|'dados'>) => rpc<void>('disparos_salvar_destinatario',{p_dados:row})
