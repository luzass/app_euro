# Disparos e resultados

## Publicacao

1. Execute `sql/disparos_captacao.sql` no SQL Editor do projeto da Unieuro. O script cria apenas objetos novos da area de disparos. Nao altera fontes academicas nem contatos do CRM.
2. Publique o aplicativo e abra `/app/disparos`. Acesso restrito aos usuarios autenticados Lucas (`lucasctdebritto@gmail.com`) e Diego (`diego.eger@unieuro.edu.br`). A verificacao de banco usa `auth.users`, nao um e-mail editavel no perfil.
3. Na aba inicial Base de publico, importe Lista Completa do arquivo do Claude. Ela e somente referencia: nao cria campanha nem contabiliza envio. A lista enviada no chat descreve colunas, nao contem os 4.839 destinatarios e nao foi carregada como dado real.
4. Na aba Disparos, crie uma campanha com processo seletivo e canal e importe o publico daquela acao, incluindo mensagem e data/hora somente quando o envio tiver sido realizado.

## Base de publico

- Uma base de referencia por PS, independente das campanhas. Importacoes adicionais atualizam ou complementam essa base por CPF/telefone, com o mesmo controle de duplicidade. Onda, score e demais metadados historicos sao preservados.
- A listagem da base consulta somente seus registros locais: nao varre inscritos ou matriculados. Nao mostra resultados de envio nem permite confirmar mensagem como enviada. A protecao e aplicada tambem pelo banco, nao apenas pela tela.
- Base e campanhas usam o mesmo mecanismo de armazenamento/importacao, distinguidos por `finalidade`. Registros de base nunca entram em campanhas, exposicoes, denominadores ou resultados. A base nao e grupo de controle.
- Pares CPF+telefone da base podem resolver a identidade de um destinatario enviado somente com telefone. Se houver conflito com outra identidade conhecida, o cruzamento fica pendente. Essa identificacao nao transforma registros de base em envios.
- A base e apenas referencia do publico: ela nao confirma consentimento de contato, disponibilidade de curso ou elegibilidade.

## Registro

- Importacao exige CPF ou telefone com DDD e aceita nome, curso, campus, mensagem original, versao/modelo, tom declarado, status, data/hora e grupo. Onda, score e outros campos historicos reconhecidos sao preservados como metadados, sem recalculo de persona.
- Cada destinatario tem ID interno estavel. CPF e prioritario; sem CPF, telefone nacional normalizado (10/11 digitos, DDD incluido). Pontuacao, +55 e 0055 nao criam outra identidade; nao se inventa DDD ou nono digito. CPF informado com formato invalido exige correcao ou limpeza do campo.
- Repeticao identica de CPF/telefone e ignorada, divergencia na mesma aba exige revisao. Telefones compartilhados por CPFs explicitos distintos nao fundem as pessoas; sem CPF, compartilhamento conhecido bloqueia associacao automatica. Outro envio deve ser outra campanha.
- Reimportar um CPF posteriormente pode enriquecer um cadastro sem CPF pelo mesmo telefone unico da campanha, preservando seu ID e o envio. O banco serializa gravacoes por campanha para evitar duplicidade por concorrencia.
- O padrao e Planejado. Importacao de publico nao comprova envio. Enviado/Entregue/Lido/Respondeu exigem texto, data/hora passada e confirmacao explicita do operador. A area nao faz disparos reais e nao acessa APIs do WhatsApp, e-mail ou OpenAI.
- Leia a data/hora sem fuso como Brasilia. Campos ISO com fuso preservam o instante. Nao ha agendamento de envio.
- O upload e dividido em lotes de 250 linhas, com limite de 20 mil por aba e 10 MB por arquivo. Cada lote e transacional. Lotes anteriores sobrevivem a falha posterior; o mesmo arquivo/contexto e idempotente. Nome do arquivo, identificador do upload e linhas normalizadas sao preservados; o arquivo binario nao e armazenado.
- Depois do primeiro envio confirmado, texto, versao, destinatario, curso, campus, metadados e instante ficam preservados. Atualizacoes de retorno usam controle de concorrencia. Importacao antiga Planejada nao desfaz envio confirmado.
- Entrega, leitura e resposta possuem tres estados: nao informado, sim, nao. Uma resposta confirma entrega, mas nao inventa recibo de leitura. Os totais de resposta sao confirmacoes observadas, nao uma taxa completa quando faltam retornos.
- O corte limita os envios e os eventos academicos. Status, recibos e contratos ativos refletem a informacao conhecida na consulta, nao uma fotografia historica desses estados.

## Cruzamento e interpretacao

- Resultados academicos usam somente inscritos e matriculados do PS selecionado. Havendo CPF, o cruzamento e exato por CPF, sem substitui-lo por telefone divergente. Sem CPF, o telefone usa os campos telefone, contato_principal, contato_2 e celular dessas fontes, mais pares CPF+telefone da base de referencia do PS. Um unico CPF associado permite cruzar inscricao e matricula desse CPF, inclusive quando a tabela de matriculados nao possui telefone.
- Telefone ligado a mais de um CPF, ou a registro academico sem CPF, deixa resultados pendentes para revisao. Nome nao e chave. Ausencia de correspondencia nao confirma que a pessoa nunca se inscreveu: depende da cobertura e atualidade dos telefones nas fontes.
- Dois registros da campanha que resolvem para o mesmo CPF nao duplicam a conversao: o primeiro envio valido e usado; os demais ficam sinalizados para revisao. Contagem de destinatarios continua mostrando os registros importados. Datas invalidas deixam a classificacao pendente; fonte ausente retorna indicador sem resultado, nao zero.
- Inscricao usa `data_inscricao`. Matricula usa `data_de_matricula`, contrato ativo e classificacao unica de calouro entre os vinculos ativos, como no painel executivo. Baixa de pagamento nao e utilizada.
- Como as fontes academicas podem conter apenas dia, resultado no mesmo dia do envio tem ordem desconhecida e e mostrado separado. Somente primeiro evento em dia posterior ao envio e dentro da janela/corte conta como novo. Registros anteriores, futuros ou fora da janela nao entram no numerador.
- Curso/campus do relatorio sao os informados no disparo. Uma conversao em outro curso do mesmo PS tambem conta no resultado global da pessoa; nao se trata de conversao exclusiva da oferta original.
- Taxas usam destinatarios enviados sem evento anterior/mesmo-dia e sem pendencia da metrica correspondente. Denominador zero e indefinido. Janelas de 7, 14, 30, 60, 90 dias ou ate o corte. Janelas concluidas sao exibidas, mas nao sao filtro causal nem validacao estatistica.
- Uma pessoa em mais de uma campanha pode aparecer nos resultados de ambas. O indicador de multiplos disparos sinaliza isso; somar campanhas nao produz pessoas unicas e nao atribui credito exclusivo.
- Grupo Controle e preservado sem envio e fora dos indicadores de envio. Esta versao nao estima lift nem efeito causal. Para isso, seriam necessarios alocacao aleatoria, referencia temporal, acompanhamento e controle de contaminacao.
- O tom e uma classificacao declarada pelo operador ou importada. Os textos originais continuam disponiveis para leitura, sem classificacao automatica por IA ou envio de dados pessoais a terceiros.
- Dados consultados apenas ao abrir, mudar filtros/pagina, concluir uma gravacao ou clicar Atualizar. Sem consultas periodicas ou gatilhos adicionais sobre inscricoes/matriculas.

## Verificacao local

- `node tools/test-disparos-import.mjs`
- `node tools/test-disparos-sql.mjs <caminho-do-pglite>`
- `node tools/verify-disparos.mjs <node-modules-com-playwright> <caminho-do-pglite>`
- `npm run build`

Os testes usam apenas dados ficticios, sem consultas nem gravacoes no projeto de producao.

O mesmo SQL tambem atualiza a primeira estrutura (chave composta de campanha+CPF) sem apagar dados. Execute a versao atualizada antes de publicar o codigo que aceita telefone.
