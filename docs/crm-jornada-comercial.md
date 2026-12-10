# Kanban: processo e atendimento separados

## Instalação

1. Executar `sql/crm_kanban_jornada_comercial.sql` no SQL Editor do Supabase.
2. Publicar a aplicação e atualizar a página dos atendentes.

O SQL é transacional e pode ser executado novamente. Não exclui contatos, fontes,
atividades, eventos, responsáveis ou cadências. Não modifica as tabelas acadêmicas.
As permissões de atendimento e de transferência de responsável continuam nas
rotinas existentes. As novas rotinas de cadência não são acessíveis anonimamente.

## Colunas

- Leads Spike: etapa inicial; a entrada das landing pages continua pela sincronização
  de `leads_cursos`. Cadastros manuais sem inscrição também permanecem nesta etapa.
- Inscrito parcial: cadastro manual com SOMENTE nome, e-mail e telefone válidos,
  sem CPF nem outros campos preenchidos. A classificação inicial é automática.
- Inscrito: inscrição localizada na origem ou avanço registrado pela equipe.
- Em avaliação: avaliação de prova ou documental, registrada pela equipe.
- Pré-matriculado: aprovado/encaminhado para finalizar matrícula.
- Matriculado: exige matrícula confirmada na base oficial.
- Desistente: continua exigindo motivo e fluxo de reabertura, sem apagar histórico.

Os campos manuais são complementares: uma inscrição confirmada supera um cadastro
parcial anterior. Uma matrícula oficial supera a posição manual no quadro. Nenhum
registro acadêmico é criado ao movimentar um cartão.

## Parcial sem CPF

O CPF pode ser NULL para um cadastro provisório. Nenhum CPF é inventado e a
restrição de unicidade dos CPFs conhecidos continua. Cadastros com CPF da LP não
são classificados como parciais pelo simples fato de terem poucos campos.

Nome + e-mail + telefone são obrigatórios para cadastrar um parcial sem CPF.
Outros dados preenchidos exigem CPF no cadastro inicial. Depois, a equipe pode
complementar a ficha e mover sua situação no processo normalmente.

Uma repetição com os três dados coincidentes recupera a ficha existente sem
rebaixar inscrição/matrícula ou transferir responsável. Coincidência de somente
telefone/e-mail ou identificação ambígua exige revisão; não há mesclagem automática.

Quando o CPF chegar de uma fonte ou de um novo cadastro completo, a vinculação
automática exige um único parcial com nome, e-mail E telefone coincidentes. Na
ficha existente também é possível informar o CPF explicitamente. Um CPF já usado
em outra ficha gera conflito para revisão, nunca exclusão ou união silenciosa.

A conciliação preserva a otimização instalada da importação e suas validações;
o SQL interrompe a instalação se não reconhecer o ponto de integração esperado.

## Atendimento

O nível de atendimento aparece na ficha e em etiquetas com texto e cor no cartão:
Abordagem (azul), Negociação (amarelo) e Fechamento (verde). O fundo inteiro do
cartão usa essa cor, com texto branco no azul/verde e escuro no amarelo. O nível
não é uma coluna.
Contatos antigos sem nível definido mostram Abordagem como padrão visual, com
essa indicação no cartão, sem editar os dados ou reiniciar a cadência legada.
Sem interação, falta de resposta e contato inválido são marcadores independentes;
não transformam alguém em desistente nem escondem sua situação acadêmica.

Novos contatos começam em Abordagem. Nos contatos anteriores à instalação, a
cadência antiga é preservada até a seleção de um nível. Selecionar o mesmo nível
comercial antigo preserva sua data inicial e tarefas concluídas. Mudar de coluna
não reinicia a cadência. Mudar efetivamente de nível inicia a nova cadência, mantendo
as chaves anteriores e o histórico. Abordagem: D+0/D+2/D+5; Negociação: D+0/D+1/D+5.

Respostas pausam a cadência atual; retomada exige ação explícita. Atendimento
retroativo é guardado, mas não conclui uma tarefa posterior. Retornos agendados e
a Lista de Ações continuam funcionando com os contatos filtrados.

## Compatibilidade

`stage` e os eventos antigos são mantidos para preservar contratos, integrações e
o histórico comercial anterior. A apresentação do novo quadro usa `process_stage`
quando houver sinalização manual e, caso contrário, a situação da origem. Os novos
campos ficam em `manual_data/current_data`; a data da cadência é controlada pelo
servidor e não pode ser enviada como edição manual.

Esta entrega altera o Kanban e sua Lista de Ações. Relatórios históricos e a Gestão
do CRM mantêm suas métricas anteriores; não reclassificamos eventos antigos como
se as novas colunas já existissem naquela época.

## Verificações

- `node tools/test-crm-journey.mjs`
- `node tools/test-crm-journey-sql.mjs <node_modules-com-pglite>`
- `node tools/verify-crm-kanban.mjs <node_modules-com-playwright>`

O teste PostgreSQL usa banco local descartável, valida permissões, gatilhos,
cadências, atendimento retroativo e precedência de inscrição/matrícula, sem tocar
no Supabase de produção.
