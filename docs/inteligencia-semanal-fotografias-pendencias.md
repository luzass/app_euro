# Fotografias e compromissos entre semanas

## Correcao da captura

A captura nao chama a OpenAI. Um corte de texto por unidades UTF-16 podia deixar metade de um
emoji no fim de um resumo, produzindo uma sequencia que PostgreSQL JSONB recusa. O corte agora
preserva pares completos; caracteres nulos sao removidos e sequencias isoladas sao reparadas.
O teste reproduz a rejeicao antiga em PostgreSQL local e verifica a gravacao do texto corrigido.
Nao foram acessados resumos reais para esse teste, nem confirmada a causa de uma requisicao
especifica em producao. Erros agora identificam o RPC e o codigo sem expor o conteudo do resumo.

O navegador envia JSON explicito e rejeita uma resposta sem fotografia, orientando a atualizar
a lista antes de criar outra. Nao ha repeticao automatica nem alteracao de fotografias salvas.

## Reuniao semanal

- Toda segunda pode haver nova fotografia e novo diagnostico, mesmo com compromissos pendentes.
- Planejadas e em andamento de semanas anteriores aparecem junto da semana escolhida.
- Concluidas com resultado ainda nao avaliado aparecem na revisao dos resultados.
- Semana original, prazo, responsavel, versao, base e historico permanecem preservados.
- A selecao para a IA prioriza pendencias e conserva um limite de 30 compromissos enviados,
  informando quantos ficaram fora. Conteudo de execucao e avaliacao continua sujeito ao opt-in.
- A IA nao deve criar uma copia do combinado antigo so porque mudou a semana.

Para a base ja instalada, executar `sql/captacao_semanal_preservar_pendencias.sql` no SQL Editor.
O patch substitui somente `weekly_list` e `weekly_ai_claim`, preservando acesso privado, trava de
geracao e limite de tentativas. Nao executa acoes, nao gera chamadas pagas e nao exige novas tabelas.
A captura com texto corrigido depende da publicacao da Edge Function; a exibicao das pendencias,
da publicacao do frontend. O SQL base tambem foi atualizado para novas instalacoes.

## Validacao

`test-weekly-intelligence.mjs`, `test-weekly-carryover.mjs`, `test-weekly-sql.mjs`,
`test-weekly-handler.mjs` e `verify-weekly-intelligence.mjs` cobrem caracteres especiais, JSONB,
falhas de captura, pendencias antigas, acesso privado, limites e fluxo desktop/mobile sem IA paga.

Referencias: [PostgreSQL JSON types](https://www.postgresql.org/docs/17/datatype-json.html),
[PostgREST PGRST102](https://docs.postgrest.org/en/stable/references/errors.html).
