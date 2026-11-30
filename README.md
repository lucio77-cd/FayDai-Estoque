# FayDai-Estoque

## Manutenção de interface — novembro de 2026

As melhorias de catálogo, navegação, acessibilidade e apresentação visual são restritas à camada de interface. A busca e os filtros consultam os produtos já carregados em memória; não gravam preferências nem alteram documentos. O formulário de cadastro apenas inicia recolhido; seus campos, validações e serviços de gravação permanecem os mesmos. As configurações de impressão continuam locais ao navegador. Nenhuma coleção, campo, regra do Firestore ou rotina de venda, entrada, saída ou vistoria foi modificada nesta manutenção.

Sistema simples de gestão de estoque, entradas, saídas e preços, pensado inicialmente para uma loja de celulares e acessórios. A primeira versão será priorizada para uso no celular e construída para ser demonstrada e validada com o responsável pela loja.

> **Status:** protótipo em desenvolvimento. Já inclui login, painel inicial (dashboard com estoque baixo, rankings e gráfico), produtos (com histórico de alteração de custo e estoque mínimo), entradas, Caixa (vendas com preço ajustável e alertas, cancelamentos e devoluções), Saídas, vistoria física, exportação para CSV e configurações. Validado em uso real: venda, devolução parcial, cancelamento, exportação CSV, Painel e estoque mínimo. Ainda falta testar: leitor de código de barras, vistoria completa e edição de custo (custo anterior).

## Objetivo

Ajudar a loja a acompanhar de forma simples:
- produtos e quantidades disponíveis;
- entradas e saídas de estoque;
- vendas e preços praticados;
- custos cadastrados, percentual de ganho e preço sugerido;
- indicadores básicos para acompanhar a operação.

O sistema começará com uma loja e um único usuário. Novas necessidades serão avaliadas após a demonstração e o uso inicial.

## Escopo da primeira versão

### 1. Cadastro de produtos
- Cadastrar e consultar produtos pelo nome e pela descrição.
- Informar o custo de aquisição cadastrado.
- Informar o percentual de ganho desejado.
- Calcular o preço sugerido a partir do custo e do percentual.
- Manter o estoque controlado exclusivamente por quantidade.
- Permitir edição dos dados do produto.
- Informar, opcionalmente, o **estoque mínimo** de cada produto.

Não haverá rastreamento individual de celulares por IMEI ou número de série.

**Estoque mínimo:** campo opcional e inteiro, definido manualmente pelo usuário. Vazio significa "sem aviso" para aquele produto. Quando o saldo fica igual ou abaixo do mínimo, o cartão do produto mostra "baixo" e o Painel lista o produto em "Estoque baixo". Uma previsão automática de duração do estoque, baseada nas saídas, fica para depois de algumas semanas de vendas reais.

### 2. Entradas de estoque
Cada entrada deverá registrar:
- produto;
- quantidade recebida;
- custo unitário informado naquela compra;
- data;
- fornecedor, quando conhecido;
- responsável pelo registro, quando aplicável;
- observação opcional.

A entrada aumenta a quantidade disponível. O custo unitário informado na entrada será guardado no histórico, mas **não atualizará automaticamente o custo cadastrado do produto**.

### 3. Saídas e vendas
- Registrar manualmente as saídas.
- Para uma venda, registrar produto, quantidade e preço praticado.
- Manter automaticamente o carrinho em rascunho no armazenamento local do navegador, para recuperá-lo após atualização ou fechamento da página.
- Bloquear a venda quando a quantidade solicitada superar o saldo disponível.
- Registrar as movimentações para permitir consultar como o saldo foi alterado.
- Permitir preço de venda diferente do preço sugerido, exibindo alertas quando o preço praticado estiver abaixo do sugerido ou do custo cadastrado. Esses alertas, por si só, não bloqueiam a venda.

### 4. Custos e precificação
O custo cadastrado será atualizado manualmente por usuário autorizado. As entradas não alteram esse custo automaticamente.

O preço sugerido seguirá a regra de percentual sobre o custo (markup):

**Preço sugerido = custo cadastrado × (1 + percentual de ganho / 100)**

Exemplo: custo de R$ 1.000,00 e percentual de ganho de 20% resultam em preço sugerido de R$ 1.200,00.

O sistema deverá distinguir:
- **faturamento:** valores das vendas registradas;
- **diferença bruta estimada:** preço praticado menos o custo cadastrado aplicável;
- **lucro líquido:** não será apresentado como apurado sem registro das despesas necessárias.

O custo cadastrado é uma referência atualizada manualmente; não deve ser confundido com custo médio calculado automaticamente a partir das compras.

Cada alteração do custo cadastrado gera um registro imutável na coleção `historico_custos` (custo anterior, novo custo, data e usuário). O cartão do produto mostra o último custo anterior e a data da alteração.

### 5. Vistoria física
- Apresentar uma lista de produtos para preencher as quantidades contadas.
- Permitir salvar uma vistoria em andamento e retomá-la.
- Ao concluir a vistoria, ajustar automaticamente o saldo dos produtos efetivamente contados.
- Registrar o saldo anterior, a quantidade contada, a diferença, a data e o responsável.
- Preservar o histórico dos ajustes.

**Regra definida (produtos não contados):**
- Produto com o campo de contagem **vazio** é considerado **não contado**: não é alterado e **mantém o saldo atual**.
- Informar **0** significa que o produto foi contado e não há nenhuma unidade: o saldo é ajustado para 0.
- Ao concluir, o sistema mostra quantos produtos foram contados, quantos terão o saldo ajustado e quantos **não foram contados**, e pede confirmação.
- A vistoria concluída registra também a lista dos produtos não contados (com o saldo mantido).
- Isso permite contar apenas parte dos produtos por vez (por exemplo, uma prateleira).

**Implementação atual:**
- Existe no máximo uma vistoria em andamento por vez. O andamento pode ser salvo e retomado; descartar uma vistoria em andamento a apaga sem alterar nenhum saldo.
- Ao concluir, a diferença é calculada com o saldo do momento da conclusão (não o de quando a contagem começou), dentro de uma transação.
- Cada produto contado registra: saldo anterior, quantidade contada, diferença, data e responsável. Os saldos só são alterados nos produtos com diferença.
- A vistoria concluída não pode ser editada nem apagada. O histórico mostra as 30 últimas vistorias; as demais permanecem salvas.
- Produtos arquivados ou excluídos durante a contagem são ignorados e ficam registrados como tal.
- Limite de 400 produtos com diferença por conclusão (limite de escritas de uma transação do Firestore); acima disso, deixe alguns produtos em branco e conclua em partes.
- Os ajustes ficam registrados na própria vistoria (coleção `vistorias`) e não aparecem nos históricos de Entradas e Saídas.

### 6. Cancelamentos e devoluções
- **Cancelamento:** manter o registro original, marcar a venda como cancelada e devolver automaticamente as quantidades ao estoque.
- **Devolução:** adicionar automaticamente ao estoque a quantidade devolvida e manter o registro da venda e da devolução.
- Vincular a devolução a uma venda existente e impedir que a quantidade devolvida ultrapasse a quantidade vendida ainda não devolvida.
- Não apagar o histórico para corrigir uma movimentação.

**Implementação atual:**
- Cada venda do histórico do Caixa tem os botões **Devolver itens** e **Cancelar venda**.
- **Cancelar venda** vale só para a venda inteira e só se ela não teve nenhuma devolução. Exige motivo, devolve todas as unidades ao estoque e marca a venda com `status: "cancelada"`, `canceladaEm`, `canceladaPor` e `motivoCancelamento`. Itens, total, custo e data da venda nunca mudam. Uma venda cancelada não pode mais ser alterada.
- **Devolver itens** é parcial, por item: o usuário informa as quantidades (até o que foi vendido menos o que já foi devolvido) e o motivo. A devolução é gravada na coleção `devolucoes` (somente criação), com o preço cobrado e o custo gravados na venda original.
- Quanto já foi devolvido de uma venda é calculado somando as devoluções dela; não existe contador gravado na venda.
- Não há limite de dias para cancelar ou devolver.
- O sistema registra apenas o valor devolvido; não controla a forma de reembolso.
- Produtos arquivados ou excluídos bloqueiam a devolução ao estoque, com aviso claro.
- Cancelamentos e devoluções não aparecem nos históricos de Entradas e Saídas: o registro do movimento é a própria venda (cancelamento) ou a devolução.
- Vendas antigas, de um formato anterior sem identificação dos produtos, não podem ser canceladas nem devolvidas pelo sistema.
- O limite "não devolver mais do que foi vendido" é conferido **dentro da transação**, com contadores gravados na própria venda (`devolvidoPorProduto` e `valorDevolvido`), e as regras do Firestore reforçam o teto do valor devolvido (soma ≤ total da venda). Assim, cancelar e devolver ao mesmo tempo em dois aparelhos não passa pelo limite: a venda muda, a transação reexecuta e a segunda operação é bloqueada. Vendas antigas, sem contador, ganham o contador na primeira devolução.

### 7. Painel inicial (dashboard)
O painel deverá apresentar, conforme existirem dados suficientes:
- quantidade de produtos cadastrados;
- valor estimado do estoque, usando o custo cadastrado vigente;
- produtos abaixo do estoque mínimo;
- total de vendas registradas;
- diferença bruta estimada das vendas;
- atalhos para cadastrar produtos e registrar movimentações.

Os indicadores devem ser calculados a partir dos registros reais do sistema. Não devem ser exibidos dados de exemplo como se fossem dados reais.

**Implementação atual:** o Painel é a primeira aba do sistema.
- **Estoque** (sempre o do momento): produtos cadastrados, unidades, produtos sem estoque e valor estimado pelo custo.
- **Estoque baixo:** produtos ativos com mínimo definido e saldo igual ou abaixo dele (os 8 mais urgentes; os demais aparecem em Produtos).
- **Vendas do período** (hoje, últimos 7 dias, este mês ou últimos 90 dias; padrão: este mês): faturamento líquido, diferença bruta estimada, ticket médio (faturamento líquido ÷ número de vendas) e unidades vendidas (vendidas menos devolvidas).
- **Mais vendidos no período:** top 5 produtos por unidades líquidas.
- **Formas de pagamento no período:** faturamento líquido por forma de pagamento; a devolução é descontada da forma usada na venda original.
- **Vendas por dia:** gráfico de barras dos últimos 7 ou 30 dias (independente do período escolhido); toque em uma barra para ver o valor do dia. Dias em que as devoluções superam as vendas aparecem sem barra.
- A diferença bruta usa o custo gravado em cada item no momento da venda; vendas antigas, feitas antes desse registro existir, ficam fora desse cálculo e o painel informa quantas foram. Produtos arquivados e saídas manuais não entram nos cálculos. O lucro líquido não é apresentado, pois as despesas ainda não são registradas.
- **Cancelamentos e devoluções no Painel:** vendas canceladas ficam fora de todos os cálculos do período (e o painel informa quantas foram). Devoluções são descontadas no período em que foram registradas, usando o preço e o custo gravados na venda original.

### 8. Exportação para CSV
Em **Configurações → Exportar dados (CSV)** há um botão para cada arquivo e um botão **Exportar tudo** (cópia de segurança).

- **Produtos:** todos os produtos (ativos e arquivados), com custo, preços, saldo, estoque mínimo e valor em estoque.
- **Vendas:** uma linha por item vendido, com status (ativa ou cancelada), preço, custo da época, forma de pagamento, quantidade devolvida e dados do cancelamento. O total da venda se repete em cada linha do item: não some essa coluna.
- **Devoluções:** uma linha por item devolvido, ligada à venda.
- **Entradas** e **Saídas:** todo o histórico.
- O filtro de período (hoje, últimos 7 dias, este mês, todo o período) vale só para Vendas e Devoluções; o padrão é "Todo o período".
- Formato: separador ponto e vírgula, vírgula decimal, datas dd/mm/aaaa e acentos corretos no Excel brasileiro.
- Os códigos de barras só com dígitos saem protegidos (`="..."`) para o Excel não transformá-los em notação científica. Textos que começam com `=`, `+`, `-` ou `@` recebem um apóstrofo na frente, para impedir que a planilha os trate como fórmula.
- Antes de gerar, o sistema lê o histórico **completo** direto do banco: a tela mostra só os últimos 90 dias, mas a exportação não. Não há nova gravação nem mudança nas regras do Firestore.
- "Exportar tudo" baixa até 5 arquivos seguidos; o navegador pode pedir permissão para múltiplos downloads. Arquivos sem registros não são baixados e o sistema avisa quais foram.
- As vistorias ainda não são exportadas.

### 9. Janela de 90 dias no histórico
Para a leitura do banco não crescer junto com a loja, a tela carrega só os **últimos 90 dias** de vendas, entradas, saídas e devoluções (`js/dados.js`, `JANELA_HISTORICO_DIAS`). O filtro é pelo campo `data` (texto `AAAA-MM-DD`).

- Produtos, saldos, vistorias e configurações vêm sempre completos: o saldo está no próprio produto.
- No Painel, a opção "Últimos 90 dias" substitui "Todo o período". Os históricos de Entradas, Caixa e Saídas mostram um aviso da janela.
- A **exportação CSV lê o histórico inteiro**, sem a janela. É o caminho para consultar registros antigos.
- Uma devolução recente de uma venda antiga continua descontando da forma de pagamento certa no Painel: a venda original é buscada por ID.
- Ao excluir um produto, o servidor confere o histórico completo (inclusive com mais de 90 dias) e arquiva em vez de excluir quando houver qualquer movimentação.
- A leitura usa consultas `where("data", ">=", ...)`. Veja o que as regras precisam permitir em `docs/colecoes-firestore.md`.

### 10. Logo na nota
A nota imprime o arquivo `logo01.png` (raiz do repositório) no topo, acima dos dados da loja. A imagem sai em tons de cinza, com no máximo 56 mm de largura e 26 mm de altura; se o arquivo não carregar, a nota sai sem ela. Para trocar a arte, substitua o arquivo mantendo o nome. Para impressora térmica, o ideal é uma versão em preto e branco, de largura próxima de 450 px (56 mm a 203 dpi).

## Regras gerais de negócio

1. Todas as quantidades serão controladas numericamente, sem identificação individual de cada unidade.
2. Toda entrada, saída ou ajuste deve gerar um registro de movimentação.
3. Uma venda não pode deixar o estoque negativo.
4. Entradas alteram a quantidade, mas não atualizam automaticamente o custo cadastrado.
5. O custo do cadastro é alterado manualmente e seu histórico de alteração deve ser preservado.
6. O preço praticado pode diferir do sugerido; o sistema informa os alertas acordados.
7. A vistoria concluída aplica os ajustes automaticamente aos produtos contados e registra as diferenças; produtos não contados mantêm o saldo.
8. Cancelamentos e devoluções mantêm seus próprios registros, sem apagar a movimentação original.
9. Valores financeiros devem ser identificados claramente para não confundir faturamento, ganho bruto estimado e lucro líquido.

## Prioridade de implementação

A primeira demonstração foi construída por etapas:

1. **Cadastro de produtos**, incluindo custo, percentual de ganho, preço sugerido e quantidade inicial.
2. **Registro de entradas**, com atualização do saldo e histórico da compra.
3. **Registro de saídas e vendas**, incluindo validação do estoque disponível.
4. **Dashboard básico**, com indicadores derivados dos registros.
5. **Vistoria física**, com contagem por lista e ajustes rastreáveis.
6. **Cancelamentos e devoluções.**
7. **Dashboard ampliado, estoque mínimo e exportação CSV** (validado em uso real).

Próximos passos previstos: página de administração (licença por data, aviso de vencimento, acompanhamento de acessos e erros) e preparação da conta do cliente. A previsão de duração do estoque fica para depois de algumas semanas de vendas reais.

## Decisões pendentes

- Validar as regras do Firestore, a autenticação e a persistência no navegador.
- Testar o leitor de código de barras, a vistoria completa e a edição de custo (custo anterior) em uso real.
- Confirmar com o responsável pela loja as necessidades adicionais após experimentar o protótipo (por exemplo, forma de reembolso e prazo para cancelar).

## Critérios para validar a demonstração

- Cadastrar um produto e calcular corretamente seu preço sugerido.
- Registrar uma entrada e conferir o novo saldo.
- Registrar uma venda e conferir a redução do saldo.
- Tentar vender mais unidades do que há disponíveis e confirmar o bloqueio.
- Atualizar a página e verificar que os dados continuam salvos.
- Conferir se os indicadores do dashboard correspondem aos registros existentes.
- Realizar uma vistoria de teste e verificar se os ajustes e o histórico estão corretos.
- Cancelar uma venda de teste e devolver itens de outra, conferindo estoque e Painel.
- Exportar os CSV e conferir se os números batem com o sistema.

## Princípio do projeto

O FayDai-Estoque começa como uma ferramenta simples para resolver necessidades reais da loja. A demonstração será usada para conversar com o responsável, observar o fluxo de trabalho e decidir quais melhorias são realmente necessárias.

As funcionalidades e regras deste documento poderão evoluir com base nessa validação, mantendo o histórico dos dados e evitando complexidade antes da hora.


## Protótipo atual

Arquivos:
- `index.html`: telas de login, painel, produtos, entradas, Caixa, saídas, vistoria, configurações (com exportação), ajuda (com busca), guia passo a passo e painel de cancelamento/devolução.
- `resultados.html`: página do desenvolvedor com as respostas da pesquisa de opinião (veja `docs/feedback.md`).
- `styles.css` e `caixa.css`: layout responsivo com prioridade para celular (o segundo cuida da tela do Caixa).
- `app.js`: ponto de entrada. Guarda parte do estado das telas (carrinho, vistoria, devolução) e liga os módulos; a busca de produtos de Entradas e Saídas fica em `js/ui/busca-movimentacoes.js`.
- `cupom.js`: cupom não fiscal (térmica 80 mm) e apoio da tela do Caixa; não acessa o Firebase.
- `logo01.png`: arte do topo da nota (veja "Logo na nota").
- `js/`: módulos ES.
  - Base: `firebase.js` (conexão, importar só uma vez), `estado.js` (estado compartilhado), `dados.js` (leitura do Firestore, com a janela de 90 dias), `constantes.js` (IDs dos documentos especiais), `utils.js`, `export.js` e `devolucoes.js` (cancelamento e devolução).
  - `servicos/`: regras e gravações no Firestore (produtos, entradas/saídas, vendas, vistoria). Não tocam na interface.
  - `ui/`: telas e eventos (painel, produtos, formulários, histórico de vendas, scanner, exportação, configurações, sessão). Não acessam o Firestore.
- `tools/verificar-modulos.mjs`: confere imports, versões e ciclos (veja abaixo).

**Cache dos módulos (`?v=`):** cada import traz `?v=AAAAMMDD-N` para o navegador não usar arquivo antigo. Ao alterar um módulo, atualize o `?v=` dele em **todos** os arquivos que o importam, e o do `app.js` no `index.html`. O mesmo módulo importado com versões diferentes vira duas instâncias separadas (estado duplicado). Antes de publicar, rode `node tools/verificar-modulos.mjs`.

### Configuração necessária no Firebase

1. Em **Authentication → Sign-in method**, habilite o provedor **E-mail/senha**.
2. Confirme que a conta de uso existe no Firebase Authentication. As regras atuais não exigem e-mail verificado; a proteção é a lista de e-mails autorizados.
3. Confirme que o Firestore está criado e que as regras publicadas autorizam somente a conta autorizada (veja a seção “Regras do Firestore”).
4. Para publicar em um host como Vercel, adicione o domínio do site em **Authentication → Settings → Authorized domains**.

### Como validar a primeira versão

1. Abra o site publicado e entre com a conta de teste.
2. Cadastre um produto com custo, percentual de ganho e quantidade inicial.
3. Confira o preço sugerido e o saldo no catálogo.
4. Registre uma entrada adicional e confira se o saldo aumenta.
5. Atualize a página e confirme que o produto e o histórico continuam disponíveis.
6. Teste o guia passo a passo: ele abre uma única vez por navegador para cada versão (`GUIA_VERSAO`), mesmo que seja fechado no “×”. Em Ajuda, “Rever o passo a passo” abre de novo. Veja `docs/feedback.md` para a pesquisa de opinião e a mensagem de dias de uso.


## Módulos Caixa e Saídas

- **Caixa:** módulo opcional para registrar vendas. O preço de cada item começa no preço de venda cadastrado e pode ser ajustado no carrinho (preço cobrado). O sistema baixa automaticamente a quantidade do estoque.
- **Alertas de preço:** o Caixa avisa quando o preço cobrado está abaixo do preço sugerido ou abaixo do custo cadastrado. Os alertas não bloqueiam a venda; se algum item estiver abaixo do custo, o sistema pede uma confirmação antes de finalizar. Preço vazio ou zero é tratado como erro e impede a finalização.
- **Carrinho recuperável:** os itens, quantidades e preços do atendimento em andamento são salvos automaticamente no armazenamento local do navegador, separados pelo UID da conta. Se a página for atualizada ou fechada, o carrinho é recuperado depois que os dados dos produtos carregam. A forma de pagamento, a data e o valor recebido também são preservados no rascunho. O carrinho não é enviado ao Firestore nem sincronizado entre aparelhos; limpar a compra ou concluir a venda remove o rascunho. Se o navegador bloquear ou apagar o armazenamento local, a recuperação não estará disponível.
- **Dados guardados em cada venda:** para cada item, o preço cobrado, o preço cadastrado, o preço sugerido e o custo cadastrado no momento da venda, além de indicadores de preço alterado, abaixo do sugerido e abaixo do custo. Isso mantém o cálculo histórico correto mesmo que o custo mude depois.
- **Saídas:** registra retiradas manuais que não são vendas: perdas, devoluções ao fornecedor, uso interno e outras saídas.
- Os dois módulos usam o mesmo cadastro e saldo dos produtos, mas mantêm históricos separados.
- Em **Configurações**, Caixa e Saídas podem ser ativados ou desativados separadamente. As abas continuam visíveis; um módulo desativado exibe um aviso e não permite novos registros.
- Desativar um módulo não apaga o histórico já registrado.
- O sistema bloqueia vendas e saídas com quantidade maior que o saldo disponível.

### Teste inicial dos módulos

1. Entre no sistema e abra **Configurações**.
2. Deixe **Caixa** desativado e salve. Abra a aba Caixa e confira se aparece o aviso.
3. Ative **Caixa** e salve.
4. Abra Caixa, pesquise produtos, ajuste as quantidades no carrinho, escolha a forma de pagamento e a data. Finalize a venda.
5. Confira se a quantidade diminuiu em Produtos e se a venda aparece no histórico do Caixa.
6. Tente vender mais unidades do que o saldo disponível; o sistema deve bloquear a operação.
7. No carrinho, altere o preço cobrado para um valor abaixo do sugerido e confira o alerta amarelo. Altere para abaixo do custo e confira o alerta vermelho e a confirmação ao finalizar.
8. Adicione itens ao carrinho, atualize a página e confirme que itens, quantidades, preços e dados de pagamento são recuperados. Limpe a compra e confirme que ela não reaparece; repita finalizando uma venda de teste.
9. Em Saídas, teste uma retirada manual com motivo, por exemplo, perda ou uso interno. Confira a baixa e o histórico.
9. Desative e reative os módulos para confirmar que o histórico permanece.

### Teste do Painel

1. Abra a aba Painel e confira se a quantidade de produtos, as unidades e o valor do estoque batem com o catálogo (soma de saldo × custo cadastrado).
2. Faça uma venda no Caixa e volte ao Painel: o faturamento e a quantidade de vendas devem aumentar.
3. Troque o período (hoje, 7 dias, este mês, todo o período) e confira se os valores mudam de acordo com as datas das vendas.
4. Confira se o aviso de vendas sem custo registrado aparece apenas quando existirem vendas antigas no período.
5. Teste os atalhos do Painel.

### Teste da Vistoria

1. Abra a aba Vistoria e toque em **Iniciar vistoria**.
2. Digite a contagem de dois ou três produtos, deixando os demais em branco. Confira a diferença exibida em cada linha e o resumo (contados, não contados, com diferença).
3. Toque em **Salvar andamento**, recarregue a página e confira se as contagens continuam lá.
4. Digite `0` em um produto com saldo e confira que ele aparece como contado, com diferença negativa.
5. Toque em **Concluir vistoria**. A confirmação deve informar quantos foram contados, quantos terão o saldo ajustado e quantos não foram contados.
6. Confirme e verifique em Produtos que só os produtos com diferença tiveram o saldo alterado e que os não contados mantiveram o saldo.
7. Abra o histórico de vistorias, toque em **Ver detalhes** e confira os ajustes (saldo anterior → contado) e a lista de não contados.
8. Inicie outra vistoria e use **Descartar vistoria**: nenhum saldo deve mudar.

### Teste de Cancelamentos e Devoluções

Use poucos produtos de teste.

1. Faça duas vendas de teste no Caixa (A e B), cada uma com 2 itens. Anote o saldo de cada produto e o faturamento do Painel.
2. Na venda A, toque em **Devolver itens**. Devolva 1 unidade de um item, com motivo. Confira: saldo do produto +1, etiqueta "Devolução parcial" e a devolução listada na venda.
3. Ainda na venda A, tente devolver mais do que o disponível: o sistema deve bloquear. Confirme que o botão **Cancelar venda** não aparece mais (a venda já teve devolução).
4. No Painel, confira que o faturamento caiu pelo valor devolvido e que a linha de vendas mostra "devoluções".
5. Na venda B, toque em **Cancelar venda**, informe o motivo e confirme. Confira: todos os itens voltaram ao estoque, a venda ficou com etiqueta "Cancelada" e os botões sumiram.
6. No Painel, confira que a venda B saiu do faturamento e que o aviso mostra "1 cancelada (fora do cálculo)".
7. Devolva o restante da venda A até esgotar: a etiqueta deve virar "Totalmente devolvida".
8. Em Produtos, tente excluir um produto que teve devolução com saldo zero: ele deve ser arquivado, não apagado.

### Teste do Painel ampliado, do estoque mínimo e da exportação CSV

**Estoque mínimo**
1. Em Produtos, edite um produto com saldo 5 e defina **Estoque mínimo = 5**. Salve.
2. O cartão do produto deve mostrar "5 un. · baixo" e "Estoque mínimo 5 un.". No Painel, em "Estoque baixo", o produto deve aparecer.
3. Registre uma entrada de 10 unidades desse produto: ele deve sair da lista de estoque baixo.
4. Edite o produto e apague o estoque mínimo (campo vazio): nenhum aviso deve aparecer para ele.

**Painel**
5. Com vendas de teste no mês, confira: ticket médio (faturamento ÷ número de vendas), unidades vendidas, top 5 mais vendidos e formas de pagamento (os valores somados devem bater com o faturamento).
6. Faça uma devolução e confira que as unidades, o faturamento e o pagamento correspondente diminuem.
7. Em "Vendas por dia", alterne entre 7 e 30 dias e toque em uma barra para ver o valor do dia.

**Exportação**
8. Em Configurações → Exportar dados, escolha "Todo o período" e toque em **Produtos**. Abra o arquivo no Excel: acentos corretos, valores com vírgula, código de barras sem notação científica.
9. Exporte **Vendas**: confira que há uma linha por item, que a venda cancelada aparece com o status "Cancelada" e que a quantidade devolvida aparece no item.
10. Exporte **Devoluções**, **Entradas** e **Saídas** e confira se os totais batem com o sistema.
11. Toque em **Exportar tudo**: o navegador pode pedir permissão para múltiplos downloads; aceite e confira os 5 arquivos.
12. Troque o período para "Hoje" e exporte **Vendas**: só as vendas de hoje devem aparecer.

**Atenção:** o registro de vendas usa a coleção `vendas`, as devoluções usam `devolucoes` e a vistoria usa `vistorias` no Cloud Firestore. Se o Firebase negar leitura ou gravação, será necessário conferir as regras publicadas do Firestore para permitir o acesso autorizado a essas coleções. O código no GitHub não altera as regras diretamente no console do Firebase.


## Regras do Firestore

As regras de segurança são publicadas no **Firebase Console → Firestore Database → Regras**. O arquivo `firestore.rules` guarda uma cópia (com marcadores no lugar dos e-mails; veja `docs/colecoes-firestore.md`). Elas devem:
- aceitar apenas contas cujo e-mail esteja em uma lista de e-mails autorizados;
- impedir saldo negativo e valores de custo ou preço negativos;
- permitir somente criação (nunca edição ou exclusão) em `entradas`, `saidas`, `historico_custos` e `devolucoes`;
- em `vendas`, permitir a criação e uma única atualização controlada: marcar a venda como cancelada, alterando apenas `status`, `canceladaEm`, `canceladaPor` e `motivoCancelamento` (com `canceladaPor` igual ao e-mail da conta); venda cancelada nunca mais muda e nenhuma venda pode ser excluída;
- exigir que o campo `usuario` das vendas, saídas e devoluções seja o e-mail da conta autenticada;
- permitir excluir produto apenas com saldo zero;
- em `vistorias`, permitir salvar, concluir ou descartar apenas vistorias em andamento; uma vistoria concluída nunca mais pode ser alterada ou apagada.

- validar `estoqueMinimo` (vazio/nulo ou inteiro maior ou igual a zero), como o aplicativo já faz;
- em `vendas`, permitir também a atualização dos contadores de devolução (`devolvidoPorProduto`, `valorDevolvido`, `ultimaDevolucaoId`, `ultimaDevolucaoEm`), sempre junto com a criação da devolução correspondente, sem passar do total da venda e nunca em venda cancelada; cancelar só se não houve devolução.

- em `procura_perdida` ("Cliente pediu e não tinha"), permitir criação e leitura (para o quadro do Painel), nunca edição ou exclusão;
- em `feedback` (pesquisa de opinião), permitir somente criação pela conta da loja e leitura apenas pela conta de administrador (bloco sugerido em `docs/feedback.md`);
- em `devolucoes`, aceitar a criação com ID gerado no cliente (`devolucoes/{id}`);
- em `vistorias`, aceitar também o documento de controle `controle_vistoria_ativa`;
- em `produtos`, aceitar os documentos especiais `catalogo_opcoes_faydai`, `configuracoes_faydai` e `contador_codigo_interno_faydai`;
- permitir consultas (`list`) de `entradas`, `saidas`, `vendas` e `devolucoes` filtradas por `data >= ...`, usadas na janela de 90 dias.

O inventário completo das coleções e o passo a passo para versionar as regras estão em `docs/colecoes-firestore.md`.

Não publique o e-mail real da conta autorizada neste repositório.


## Painel: indicadores de decisão (`js/analise.js`)

Funções puras e testadas (`tests/analise.test.mjs`): comparação com o período anterior (▲/▼), margem bruta %, ranking por unidades ou lucro, alerta de venda abaixo do custo, reposição sugerida (ritmo de vendas dos últimos 30 dias, cobertura < 7 dias, alvo de 14 dias), produtos parados (30 dias) e "Mais procurados que faltaram" (`procura_perdida`, leitura liberada nas regras; sem a regra publicada só esse quadro some).
