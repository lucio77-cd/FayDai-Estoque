// analise.js — cálculos do Painel (comparativo, margem, ranking por lucro, vendas abaixo do custo,
// produtos parados, reposição pelo ritmo de venda e procuras sem estoque).
// Funções puras: recebem os registros já carregados e devolvem números e listas. Não acessam a tela
// nem o Firebase, para poderem ser testadas e para o Painel e os testes usarem as mesmas contas.
import {
  roundMoney, saleItemsOf, saleTotalOf, returnTotalOf, saleDateOf, returnDateOf, normalizeText, minStockOf
} from "./utils.js?v=20261104-1";

// ---------- Parâmetros (um lugar só para ajustar as regras) ----------
export const DIAS_PARADO = 30;          // produto com estoque e sem venda há tantos dias é "parado"
export const DIAS_RITMO = 30;           // janela usada para medir o ritmo de venda
export const DIAS_MINIMOS_RITMO = 7;    // sem pelo menos 7 dias de vendas, não sugere reposição
export const MIN_UNIDADES_RITMO = 3;    // produto que vendeu menos que isso no período não entra (ruído)
export const DIAS_COBERTURA_ALERTA = 7; // sugere repor quando o estoque dura menos que isso
export const DIAS_COBERTURA_ALVO = 14;  // a sugestão de compra cobre este número de dias

// ---------- Datas (texto AAAA-MM-DD, calendário local) ----------
export function deslocarData(data, dias) {
  const [ano, mes, dia] = String(data).split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

export function diasEntre(inicio, fim) {
  const ms = (texto) => { const [a, m, d] = String(texto).split("-").map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((ms(fim) - ms(inicio)) / 86400000);
}

const doisDigitos = (n) => String(n).padStart(2, "0");

// "today" | "week" | "month" | "all"  ->  { inicio, fim }  (inicio null = tudo o que foi carregado)
export function periodoAtual(periodo, hoje) {
  if (periodo === "today") return { inicio: hoje, fim: hoje };
  if (periodo === "week") return { inicio: deslocarData(hoje, -6), fim: hoje };
  if (periodo === "month") return { inicio: `${hoje.slice(0, 7)}-01`, fim: hoje };
  return { inicio: null, fim: hoje };
}

// Período usado na comparação, do mesmo tamanho (ou o mesmo trecho do mês anterior). "all": sem comparação.
export function periodoAnterior(periodo, hoje) {
  if (periodo === "today") {
    const dia = deslocarData(hoje, -1);
    return { inicio: dia, fim: dia, rotulo: "ontem" };
  }
  if (periodo === "week") return { inicio: deslocarData(hoje, -13), fim: deslocarData(hoje, -7), rotulo: "os 7 dias anteriores" };
  if (periodo === "month") {
    const [ano, mes, dia] = hoje.split("-").map(Number);
    const anoAnterior = mes === 1 ? ano - 1 : ano;
    const mesAnterior = mes === 1 ? 12 : mes - 1;
    const ultimoDia = new Date(Date.UTC(anoAnterior, mesAnterior, 0)).getUTCDate();
    const prefixo = `${anoAnterior}-${doisDigitos(mesAnterior)}`;
    return { inicio: `${prefixo}-01`, fim: `${prefixo}-${doisDigitos(Math.min(dia, ultimoDia))}`, rotulo: "o mesmo período do mês anterior" };
  }
  return null;
}

const dentro = (data, inicio, fim) => Boolean(data) && (!inicio || data >= inicio) && (!fim || data <= fim);

// Variação em % (uma casa decimal). Sem base (anterior zero ou negativo): null.
export function variacaoPercentual(atual, anterior) {
  const base = Number(anterior);
  if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(Number(atual))) return null;
  return Math.round(((Number(atual) - base) / base) * 1000) / 10;
}

// ---------- Resumo de um período ----------
// Mesmas regras que o Painel sempre usou: venda cancelada fica de fora; devolução é descontada no período
// em que foi registrada; a diferença bruta só conta itens com o custo da época gravado na venda.
export function resumirPeriodo({ vendas = [], devolucoes = [], inicio = null, fim = null }) {
  const doPeriodo = vendas.filter((sale) => dentro(saleDateOf(sale), inicio, fim));
  const vendasContadas = doPeriodo.filter((sale) => sale.status !== "cancelada");
  const devolucoesDoPeriodo = devolucoes.filter((item) => dentro(returnDateOf(item), inicio, fim));

  let faturamento = 0;
  let diferenca = 0;
  let receitaComCusto = 0;
  let vendasSemCusto = 0;
  let unidades = 0;
  vendasContadas.forEach((sale) => {
    const itens = Array.isArray(sale.itens) ? sale.itens : [];
    faturamento += saleTotalOf(sale);
    unidades += saleItemsOf(sale).reduce((soma, item) => soma + (Number(item.quantidade) || 0), 0);
    let faltaCusto = !itens.length;
    itens.forEach((item) => {
      if (typeof item.custoUnitario === "number") {
        const quantidade = Number(item.quantidade) || 0;
        const preco = Number(item.precoUnitario) || 0;
        diferenca += roundMoney(quantidade * (preco - item.custoUnitario));
        receitaComCusto += roundMoney(quantidade * preco);
      } else faltaCusto = true;
    });
    if (faltaCusto) vendasSemCusto += 1;
  });

  let devolvido = 0;
  let diferencaDevolvida = 0;
  let receitaDevolvidaComCusto = 0;
  let unidadesDevolvidas = 0;
  devolucoesDoPeriodo.forEach((item) => {
    devolvido += returnTotalOf(item);
    (Array.isArray(item.itens) ? item.itens : []).forEach((linha) => {
      const quantidade = Number(linha.quantidade) || 0;
      unidadesDevolvidas += quantidade;
      if (typeof linha.custoUnitario === "number") {
        const preco = Number(linha.precoUnitario) || 0;
        diferencaDevolvida += roundMoney(quantidade * (preco - linha.custoUnitario));
        receitaDevolvidaComCusto += roundMoney(quantidade * preco);
      }
    });
  });

  const faturamentoLiquido = roundMoney(faturamento - devolvido);
  const diferencaLiquida = roundMoney(diferenca - diferencaDevolvida);
  const baseMargem = roundMoney(receitaComCusto - receitaDevolvidaComCusto);
  return {
    vendasContadas,
    devolucoesDoPeriodo,
    numeroVendas: vendasContadas.length,
    canceladas: doPeriodo.length - vendasContadas.length,
    faturamentoBruto: roundMoney(faturamento),
    devolvido: roundMoney(devolvido),
    faturamento: faturamentoLiquido,
    diferenca: diferencaLiquida,
    // Margem bruta = diferença bruta ÷ valor vendido (só dos itens com custo conhecido). Sem base: null.
    margem: baseMargem > 0 ? Math.round((diferencaLiquida / baseMargem) * 1000) / 10 : null,
    ticketMedio: vendasContadas.length ? roundMoney(faturamentoLiquido / vendasContadas.length) : null,
    unidadesVendidas: unidades,
    unidadesDevolvidas,
    unidades: unidades - unidadesDevolvidas,
    vendasSemCusto
  };
}

// Compara o período atual com o anterior. Cada indicador devolve { anterior, variacao } (variacao null = sem base).
// "dadosDesde": primeiro dia carregado; se o período anterior começa antes disso, não há base honesta.
export function compararPeriodos({ periodo, hoje, vendas, devolucoes, atual, dadosDesde = null }) {
  const anterior = periodoAnterior(periodo, hoje);
  if (!anterior) return null;
  if (dadosDesde && anterior.inicio < dadosDesde) return { rotulo: anterior.rotulo, disponivel: false };
  const base = resumirPeriodo({ vendas, devolucoes, inicio: anterior.inicio, fim: anterior.fim });
  const item = (valorAtual, valorAnterior) => ({ anterior: valorAnterior, variacao: variacaoPercentual(valorAtual, valorAnterior) });
  return {
    rotulo: anterior.rotulo,
    disponivel: true,
    faturamento: item(atual.faturamento, base.faturamento),
    numeroVendas: item(atual.numeroVendas, base.numeroVendas),
    ticketMedio: item(atual.ticketMedio, base.ticketMedio),
    diferenca: item(atual.diferenca, base.diferenca),
    unidades: item(atual.unidades, base.unidades)
  };
}

// ---------- Ranking de produtos ----------
// Une vendas e devoluções por produto. Lucro = (preço − custo da época) × quantidade, só onde há custo gravado.
export function agruparProdutos(vendasContadas = [], devolucoes = []) {
  const mapa = new Map();
  const linhaDe = (chave, nome) => {
    if (!mapa.has(chave)) mapa.set(chave, { nome, unidades: 0, receita: 0, lucro: 0, unidadesSemCusto: 0 });
    return mapa.get(chave);
  };
  const subtotal = (item, quantidade) => (typeof item.subtotal === "number" ? item.subtotal : roundMoney(quantidade * (Number(item.precoUnitario) || 0)));
  const aplicar = (item, sinal) => {
    const nome = item.produtoNome || item.nome || "Produto";
    const linha = linhaDe(item.produtoId || `nome:${normalizeText(nome)}`, nome);
    const quantidade = Number(item.quantidade) || 0;
    linha.unidades += sinal * quantidade;
    linha.receita = roundMoney(linha.receita + sinal * subtotal(item, quantidade));
    if (typeof item.custoUnitario === "number") {
      linha.lucro = roundMoney(linha.lucro + sinal * quantidade * ((Number(item.precoUnitario) || 0) - item.custoUnitario));
    } else linha.unidadesSemCusto += sinal * quantidade;
  };
  vendasContadas.forEach((sale) => saleItemsOf(sale).forEach((item) => aplicar(item, 1)));
  devolucoes.forEach((item) => (Array.isArray(item.itens) ? item.itens : []).forEach((linha) => aplicar(linha, -1)));
  return [...mapa.values()];
}

export function rankingProdutos({ vendasContadas, devolucoes, criterio = "unidades", limite = 5 }) {
  const linhas = agruparProdutos(vendasContadas, devolucoes);
  if (criterio === "lucro") {
    return linhas.filter((linha) => linha.lucro > 0).sort((a, b) => b.lucro - a.lucro || b.unidades - a.unidades).slice(0, limite);
  }
  return linhas.filter((linha) => linha.unidades > 0).sort((a, b) => b.unidades - a.unidades || b.receita - a.receita).slice(0, limite);
}

// ---------- Vendas abaixo do custo ----------
export function vendasAbaixoDoCusto(vendasContadas = []) {
  const itens = [];
  const vendasAfetadas = new Set();
  vendasContadas.forEach((sale) => {
    (Array.isArray(sale.itens) ? sale.itens : []).forEach((item) => {
      if (typeof item.custoUnitario !== "number" || typeof item.precoUnitario !== "number") return;
      if (item.precoUnitario >= item.custoUnitario) return;
      const quantidade = Number(item.quantidade) || 0;
      vendasAfetadas.add(sale.id || sale);
      itens.push({
        data: saleDateOf(sale),
        nome: item.produtoNome || "Produto",
        quantidade,
        preco: item.precoUnitario,
        custo: item.custoUnitario,
        prejuizo: roundMoney(quantidade * (item.custoUnitario - item.precoUnitario))
      });
    });
  });
  itens.sort((a, b) => b.prejuizo - a.prejuizo);
  return { itens, numeroVendas: vendasAfetadas.size, prejuizoTotal: roundMoney(itens.reduce((soma, item) => soma + item.prejuizo, 0)) };
}

// ---------- Histórico de vendas disponível ----------
function primeiraVenda(vendas) {
  return vendas.filter((sale) => sale.status !== "cancelada").map(saleDateOf).filter(Boolean).sort()[0] || null;
}

// Unidades líquidas (vendidas − devolvidas) por produto no trecho [inicio, fim].
function unidadesPorProduto({ vendas, devolucoes, inicio, fim }) {
  const mapa = new Map();
  const somar = (id, quantidade) => { if (id) mapa.set(id, (mapa.get(id) || 0) + quantidade); };
  vendas.filter((sale) => sale.status !== "cancelada" && dentro(saleDateOf(sale), inicio, fim))
    .forEach((sale) => (Array.isArray(sale.itens) ? sale.itens : []).forEach((item) => somar(item.produtoId, Number(item.quantidade) || 0)));
  devolucoes.filter((item) => dentro(returnDateOf(item), inicio, fim))
    .forEach((item) => (Array.isArray(item.itens) ? item.itens : []).forEach((linha) => somar(linha.produtoId, -(Number(linha.quantidade) || 0))));
  return mapa;
}

// ---------- Produtos parados (dinheiro parado) ----------
// Só aparece quando o histórico de vendas já cobre o período inteiro; antes disso, todo produto pareceria parado.
export function produtosParados({ produtos = [], vendas = [], entradas = [], hoje, dias = DIAS_PARADO }) {
  const limite = deslocarData(hoje, -dias);
  const primeira = primeiraVenda(vendas);
  if (!primeira || primeira > limite) return { disponivel: false, dias, itens: [], valorTotal: 0 };

  const ultimaVenda = new Map();
  vendas.filter((sale) => sale.status !== "cancelada").forEach((sale) => {
    const data = saleDateOf(sale);
    (Array.isArray(sale.itens) ? sale.itens : []).forEach((item) => {
      if (item.produtoId && data && (!ultimaVenda.has(item.produtoId) || data > ultimaVenda.get(item.produtoId))) ultimaVenda.set(item.produtoId, data);
    });
  });
  // Mercadoria que chegou ou foi cadastrada há pouco ainda não teve tempo de vender.
  const chegouRecente = new Set(entradas.filter((entrada) => entrada.produtoId && (entrada.data || "") >= limite).map((entrada) => entrada.produtoId));

  const itens = produtos
    .filter((produto) => !produto.arquivado && (Number(produto.quantidade) || 0) > 0)
    .filter((produto) => !((produto.criadoEmData || "") >= limite) && !chegouRecente.has(produto.id))
    .filter((produto) => !((ultimaVenda.get(produto.id) || "") >= limite))
    .map((produto) => {
      const quantidade = Number(produto.quantidade) || 0;
      const ultima = ultimaVenda.get(produto.id) || null;
      return {
        produto,
        quantidade,
        valorParado: roundMoney(quantidade * roundMoney(produto.custo)),
        diasSemVenda: ultima ? diasEntre(ultima, hoje) : null // null = nenhuma venda nos dias carregados
      };
    })
    .sort((a, b) => b.valorParado - a.valorParado || String(a.produto.nome || "").localeCompare(String(b.produto.nome || ""), "pt-BR"));
  return { disponivel: true, dias, itens, valorTotal: roundMoney(itens.reduce((soma, item) => soma + item.valorParado, 0)) };
}

// ---------- Reposição pelo ritmo de venda ----------
// Estoque ÷ média diária das últimas semanas = quantos dias ainda dura. Complementa o "estoque mínimo",
// que só avisa para os produtos em que alguém definiu um mínimo.
export function reposicaoSugerida({ produtos = [], vendas = [], devolucoes = [], hoje }) {
  const primeira = primeiraVenda(vendas);
  if (!primeira) return { disponivel: false, itens: [] };
  const diasDeHistorico = diasEntre(primeira, hoje) + 1;
  if (diasDeHistorico < DIAS_MINIMOS_RITMO) return { disponivel: false, itens: [] };
  const janela = Math.min(DIAS_RITMO, diasDeHistorico);
  const unidades = unidadesPorProduto({ vendas, devolucoes, inicio: deslocarData(hoje, -(janela - 1)), fim: hoje });

  const itens = produtos
    .filter((produto) => !produto.arquivado && unidades.get(produto.id) >= MIN_UNIDADES_RITMO)
    .map((produto) => {
      const quantidade = Math.max(0, Number(produto.quantidade) || 0);
      const mediaDia = unidades.get(produto.id) / janela;
      const diasDeEstoque = quantidade / mediaDia;
      return {
        produto,
        quantidade,
        vendidoNoPeriodo: unidades.get(produto.id),
        mediaDia,
        diasDeEstoque,
        sugerido: Math.max(1, Math.ceil(mediaDia * DIAS_COBERTURA_ALVO - quantidade)),
        comMinimo: minStockOf(produto) !== null
      };
    })
    .filter((item) => item.diasDeEstoque < DIAS_COBERTURA_ALERTA)
    .sort((a, b) => a.diasDeEstoque - b.diasDeEstoque || b.mediaDia - a.mediaDia);
  return { disponivel: true, janela, itens };
}

// ---------- "Cliente pediu e não tinha" ----------
// Agrupa pelo texto sem diferenciar maiúsculas, acentos ou espaços repetidos.
export function agruparProcuras(procuras = [], limite = 8) {
  const grupos = new Map();
  procuras.forEach((registro) => {
    const texto = String(registro.descricao || "").trim().replace(/\s+/g, " ");
    const chave = normalizeText(texto);
    if (!chave) return;
    const quando = String(registro.dataHora || registro.data || "");
    const atual = grupos.get(chave);
    if (!atual) grupos.set(chave, { nome: texto, vezes: 1, ultima: registro.data || "", quando });
    else {
      atual.vezes += 1;
      if (quando > atual.quando) { atual.quando = quando; atual.ultima = registro.data || atual.ultima; atual.nome = texto; }
    }
  });
  const lista = [...grupos.values()].sort((a, b) => b.vezes - a.vezes || b.quando.localeCompare(a.quando));
  return { itens: lista.slice(0, limite), totalProdutos: lista.length, totalPedidos: lista.reduce((soma, item) => soma + item.vezes, 0) };
}
