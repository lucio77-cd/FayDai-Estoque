import { $, money, roundMoney, toDateString, dateToday, formatDate, escapeHtml, cleanOption, minStockOf, isLowStock, saleDateOf, returnDateOf, saleTotalOf, returnTotalOf, onEvent } from "../utils.js?v=20261104-1";
import { products, entries, sales, saleReturns, procuras, estadoUi } from "../estado.js?v=20261129-1";
import { historyCutoff } from "../dados.js?v=20261129-1";
import {
  periodoAtual, resumirPeriodo, compararPeriodos, rankingProdutos, vendasAbaixoDoCusto, produtosParados,
  reposicaoSugerida, agruparProcuras, DIAS_PARADO, DIAS_COBERTURA_ALVO
} from "../analise.js?v=20261129-1";

let dailySeries = [];

// ---------- Painel inicial (dashboard) ----------

const pct = (valor) => `${Math.abs(valor).toFixed(1).replace(".", ",")}%`;

// Produtos ativos com saldo igual ou abaixo do estoque mínimo definido pelo usuário.
function renderLowStock(activeProducts) {
  const container = $("#dash-low-stock");
  const withMinimum = activeProducts.filter((product) => minStockOf(product) !== null);
  if (!withMinimum.length) {
    container.innerHTML = '<div class="empty-state">Nenhum produto tem estoque mínimo definido.<br>Defina em Produtos → Editar para receber avisos aqui.</div>';
    return;
  }
  const low = withMinimum.filter(isLowStock).sort((a, b) => (
    ((Number(a.quantidade) || 0) - minStockOf(a)) - ((Number(b.quantidade) || 0) - minStockOf(b))
    || String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR")
  ));
  if (!low.length) {
    container.innerHTML = '<div class="dash-ok">Nenhum produto abaixo do estoque mínimo.</div>';
    return;
  }
  const shown = low.slice(0, 8);
  container.innerHTML = `<div class="low-list">${shown.map((product) => {
    const balance = Number(product.quantidade) || 0;
    return `<div class="low-row">
      <div class="low-main"><strong>${escapeHtml(product.nome)}</strong><small>Mínimo definido: ${minStockOf(product)} un.</small></div>
      <span class="low-badge${balance <= 0 ? " zero" : ""}">${balance <= 0 ? "Sem estoque" : `${balance} un.`}</span>
    </div>`;
  }).join("")}</div>${low.length > shown.length ? `<p class="low-more">+ ${low.length - shown.length} produto(s) abaixo do mínimo. Veja a lista completa em Produtos.</p>` : ""}`;
}

// Reposição pelo ritmo de venda: estoque ÷ média diária. Complementa o estoque mínimo (que depende de alguém defini-lo).
function renderRestock(resultado) {
  const container = $("#dash-restock");
  if (!resultado.disponivel) {
    container.innerHTML = '<div class="empty-state">Esta lista aparece depois de 7 dias de vendas registradas.</div>';
    return;
  }
  if (!resultado.itens.length) {
    container.innerHTML = '<div class="dash-ok">Nenhum produto com ritmo de venda corre risco de acabar na próxima semana.</div>';
    return;
  }
  const ritmo = (media) => (media >= 1
    ? `${(Math.round(media * 10) / 10).toString().replace(".", ",")} por dia`
    : `${Math.max(1, Math.round(media * 7))} por semana`);
  const duracao = (item) => {
    if (item.quantidade <= 0) return "Acabou";
    return item.diasDeEstoque < 1 ? "dura < 1 dia" : `dura ~${Math.floor(item.diasDeEstoque)} dia${Math.floor(item.diasDeEstoque) === 1 ? "" : "s"}`;
  };
  const mostrados = resultado.itens.slice(0, 8);
  container.innerHTML = `<div class="low-list">${mostrados.map((item) => `<div class="low-row">
      <div class="low-main"><strong>${escapeHtml(item.produto.nome)}</strong><small>Vende cerca de ${ritmo(item.mediaDia)} · para ${DIAS_COBERTURA_ALVO} dias, compre ~${item.sugerido} un.</small></div>
      <span class="low-badge${item.quantidade <= 0 ? " zero" : ""}">${duracao(item)}</span>
    </div>`).join("")}</div>${resultado.itens.length > mostrados.length ? `<p class="low-more">+ ${resultado.itens.length - mostrados.length} produto(s) com estoque curto.</p>` : ""}
    <p class="dash-note">Calculado pelo ritmo de vendas dos últimos ${resultado.janela} dias. É uma estimativa: ajuste pela sua experiência (promoções, datas e sazonalidade não entram na conta).</p>`;
}

// Dinheiro parado: produtos com estoque que não venderam nos últimos 30 dias.
function renderStale(resultado) {
  const container = $("#dash-stale");
  if (!resultado.disponivel) {
    container.innerHTML = `<div class="empty-state">Esta lista aparece depois de ${DIAS_PARADO} dias de vendas registradas.</div>`;
    return;
  }
  if (!resultado.itens.length) {
    container.innerHTML = `<div class="dash-ok">Todo produto com estoque vendeu nos últimos ${DIAS_PARADO} dias.</div>`;
    return;
  }
  const mostrados = resultado.itens.slice(0, 8);
  container.innerHTML = `<p class="dash-note stale-total"><strong>${money(resultado.valorTotal)}</strong> do seu dinheiro (pelo custo) está em ${resultado.itens.length} ${resultado.itens.length === 1 ? "produto que não vendeu" : "produtos que não venderam"} nos últimos ${DIAS_PARADO} dias.</p>
    <div class="low-list">${mostrados.map((item) => `<div class="low-row">
      <div class="low-main"><strong>${escapeHtml(item.produto.nome)}</strong><small>${item.quantidade} un. · ${item.diasSemVenda === null ? "sem venda no histórico carregado (90 dias)" : `última venda há ${item.diasSemVenda} dias`}</small></div>
      <span class="low-badge">${money(item.valorParado)}</span>
    </div>`).join("")}</div>${resultado.itens.length > mostrados.length ? `<p class="low-more">+ ${resultado.itens.length - mostrados.length} produto(s) parado(s).</p>` : ""}`;
}

// "Cliente pediu e não tinha": o que mais faltou na prateleira.
function renderLostDemand() {
  const section = $("#dash-lost-section");
  section.hidden = !estadoUi.procurasAvailable;
  if (!estadoUi.procurasAvailable) return;
  const container = $("#dash-lost-demand");
  const resultado = agruparProcuras(procuras, 8);
  if (!resultado.itens.length) {
    container.innerHTML = '<div class="empty-state">Nenhuma procura registrada ainda.<br>No Caixa, use “Cliente pediu e não tinha” sempre que alguém pedir algo que você não tem.</div>';
    return;
  }
  container.innerHTML = `<p class="dash-note">${resultado.totalPedidos} ${resultado.totalPedidos === 1 ? "pedido" : "pedidos"} de ${resultado.totalProdutos} ${resultado.totalProdutos === 1 ? "item" : "itens"} que você não tinha, nos últimos 90 dias.</p>
    <div class="low-list">${resultado.itens.map((item) => `<div class="low-row">
      <div class="low-main"><strong>${escapeHtml(item.nome)}</strong><small>Última vez: ${escapeHtml(formatDate(item.ultima).slice(0, 5))}</small></div>
      <span class="low-badge">${item.vezes}×</span>
    </div>`).join("")}</div>`;
}

// Faturamento líquido por forma de pagamento (devoluções descontadas da forma usada na venda).
function renderPaymentBreakdown(countedSales, periodReturns) {
  const container = $("#dash-payments");
  const totals = new Map();
  const add = (name, value) => {
    const key = cleanOption(name) || "Não informado";
    totals.set(key, roundMoney((totals.get(key) || 0) + value));
  };
  countedSales.forEach((sale) => add(sale.formaPagamento, saleTotalOf(sale)));
  periodReturns.forEach((saleReturn) => {
    const sale = sales.find((item) => item.id === saleReturn.vendaId);
    add(sale?.formaPagamento ?? saleReturn.formaPagamentoVenda, -returnTotalOf(saleReturn));
  });
  const rows = [...totals.entries()].filter(([, value]) => value !== 0).sort((a, b) => b[1] - a[1]);
  if (!rows.length) {
    container.innerHTML = '<div class="empty-state">Nenhuma venda no período.</div>';
    return;
  }
  const positiveSum = rows.reduce((sum, [, value]) => sum + Math.max(value, 0), 0);
  container.innerHTML = `<div class="bar-list">${rows.map(([name, value]) => {
    const share = positiveSum > 0 && value > 0 ? (value / positiveSum) * 100 : 0;
    return `<div class="bar-row">
      <div class="bar-head"><span>${escapeHtml(name)}${share ? ` · ${Math.round(share)}%` : ""}</span><strong>${money(value)}</strong></div>
      <div class="bar-track"><div class="bar-fill" style="width:${share.toFixed(1)}%"></div></div>
    </div>`;
  }).join("")}</div>`;
}

// Top 5 por unidades líquidas (vendidas menos devolvidas) ou por lucro (preço − custo da época).
function renderTopProducts(countedSales, periodReturns) {
  const container = $("#dash-top-products");
  const criterio = $("#dash-top-criterion").value === "lucro" ? "lucro" : "unidades";
  const ranking = rankingProdutos({ vendasContadas: countedSales, devolucoes: periodReturns, criterio });
  if (!ranking.length) {
    container.innerHTML = criterio === "lucro"
      ? '<div class="empty-state">Nenhum produto com lucro registrado no período.<br>O lucro só conta vendas que guardam o custo do produto.</div>'
      : '<div class="empty-state">Nenhuma venda no período.</div>';
    return;
  }
  container.innerHTML = `<ol class="rank-list">${ranking.map((row, index) => `
    <li class="rank-row">
      <span class="rank-pos">${index + 1}</span>
      <div class="rank-main"><strong>${escapeHtml(row.nome)}</strong><small>${criterio === "lucro" ? `${row.unidades} un. · ${money(row.receita)} vendidos` : `${money(row.receita)} no período`}</small></div>
      <span class="rank-units">${criterio === "lucro" ? money(row.lucro) : `${row.unidades} un.`}</span>
    </li>`).join("")}</ol>`;
}

// Gráfico de vendas líquidas por dia (últimos 7 ou 30 dias).
function renderDailyChart() {
  const chart = $("#dash-daily-chart");
  const detail = $("#dash-daily-detail");
  const days = Number($("#dashboard-daily-range").value) === 30 ? 30 : 7;
  const now = new Date();
  const dates = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    dates.push(toDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)));
  }
  const totals = new Map(dates.map((date) => [date, 0]));
  sales.filter((sale) => sale.status !== "cancelada").forEach((sale) => {
    const date = saleDateOf(sale);
    if (totals.has(date)) totals.set(date, roundMoney(totals.get(date) + saleTotalOf(sale)));
  });
  saleReturns.forEach((saleReturn) => {
    const date = returnDateOf(saleReturn);
    if (totals.has(date)) totals.set(date, roundMoney(totals.get(date) - returnTotalOf(saleReturn)));
  });
  dailySeries = dates.map((date) => ({ date, value: totals.get(date) }));
  if (dailySeries.every((item) => item.value === 0)) {
    chart.innerHTML = `<div class="empty-state">Nenhuma venda nos últimos ${days} dias.</div>`;
    detail.textContent = "";
    return;
  }
  const max = Math.max(...dailySeries.map((item) => item.value), 0);
  const total = roundMoney(dailySeries.reduce((sum, item) => sum + item.value, 0));
  const best = dailySeries.reduce((top, item) => (item.value > top.value ? item : top), dailySeries[0]);
  const bars = dailySeries.map((item, index) => {
    const height = max > 0 && item.value > 0 ? Math.max((item.value / max) * 100, 3) : 0;
    return `<button type="button" class="chart-bar-wrap" data-chart-index="${index}" aria-label="${escapeHtml(formatDate(item.date))}: ${escapeHtml(money(item.value))}"><span class="chart-bar" style="height:${height.toFixed(1)}%"></span></button>`;
  }).join("");
  const labels = dailySeries.map((item, index) => {
    const label = days === 7
      ? `${item.date.slice(8)}/${item.date.slice(5, 7)}`
      : (index % 5 === 0 || index === days - 1 ? item.date.slice(8) : "");
    return `<span>${label}</span>`;
  }).join("");
  chart.innerHTML = `<div class="chart-plot">${bars}</div><div class="chart-axis">${labels}</div>`;
  detail.textContent = `Total: ${money(total)} · Média por dia: ${money(roundMoney(total / days))} · Melhor dia: ${formatDate(best.date).slice(0, 5)} (${money(best.value)}). Toque em uma barra para ver o valor do dia.`;
}

// Seta de variação em cada cartão: ▲ subiu, ▼ caiu, = igual. Sem base (período anterior sem vendas): "sem base".
function renderDelta(selector, indicador, rotulo) {
  const elemento = $(selector);
  elemento.className = "stat-delta";
  if (!indicador) { elemento.hidden = true; elemento.textContent = ""; return; }
  elemento.hidden = false;
  const variacao = indicador.variacao;
  if (variacao === null) {
    elemento.classList.add("nobase");
    elemento.textContent = "sem base de comparação";
    elemento.removeAttribute("aria-label");
  } else if (variacao === 0) {
    elemento.classList.add("flat");
    elemento.textContent = "= igual";
    elemento.setAttribute("aria-label", `Igual a ${rotulo}`);
  } else {
    elemento.classList.add(variacao > 0 ? "up" : "down");
    elemento.textContent = `${variacao > 0 ? "▲" : "▼"} ${pct(variacao)}`;
    elemento.setAttribute("aria-label", `${pct(variacao)} ${variacao > 0 ? "a mais" : "a menos"} que ${rotulo}`);
  }
}

function renderComparison(comparativo) {
  const nota = $("#dash-compare-note");
  const cartoes = [
    ["#dash-revenue-delta", "faturamento"], ["#dash-avg-ticket-delta", "ticketMedio"],
    ["#dash-gross-delta", "diferenca"], ["#dash-units-delta", "unidades"]
  ];
  if (!comparativo || !comparativo.disponivel) {
    cartoes.forEach(([selector]) => renderDelta(selector, null));
    nota.textContent = comparativo ? `Sem dados suficientes para comparar com ${comparativo.rotulo}.` : "";
    return;
  }
  cartoes.forEach(([selector, campo]) => renderDelta(selector, comparativo[campo], comparativo.rotulo));
  nota.textContent = `As setas comparam com ${comparativo.rotulo} (faturamento de ${money(comparativo.faturamento.anterior)}).`;
}

function renderBelowCost(vendasContadas) {
  const container = $("#dash-below-cost");
  const resultado = vendasAbaixoDoCusto(vendasContadas);
  container.hidden = resultado.itens.length === 0;
  if (!resultado.itens.length) { container.innerHTML = ""; return; }
  const mostrados = resultado.itens.slice(0, 5);
  container.innerHTML = `<div class="alert-below-cost" role="status">
    <strong>${resultado.numeroVendas} ${resultado.numeroVendas === 1 ? "venda teve" : "vendas tiveram"} item vendido abaixo do custo neste período.</strong>
    <span>Prejuízo estimado nesses itens: <strong>${money(resultado.prejuizoTotal)}</strong>. Confira se o desconto foi de propósito.</span>
    <details><summary>Ver itens</summary><ul>${mostrados.map((item) => `<li>${escapeHtml(item.nome)} · ${escapeHtml(formatDate(item.data).slice(0, 5))} · ${item.quantidade} un. a ${money(item.preco)} (custo ${money(item.custo)}) · −${money(item.prejuizo)}</li>`).join("")}</ul>${resultado.itens.length > mostrados.length ? `<p class="low-more">+ ${resultado.itens.length - mostrados.length} item(ns).</p>` : ""}</details>
  </div>`;
}

// Todos os indicadores são calculados a partir dos registros reais carregados do Firestore (js/analise.js).
// Vendas canceladas ficam fora do cálculo; devoluções são descontadas no período em que foram registradas.
function renderDashboard() {
  const activeProducts = products.filter((product) => !product.arquivado);
  const isEmpty = !activeProducts.length && !sales.length;
  $("#dashboard-empty").hidden = !isEmpty;
  $("#dashboard-stats").hidden = isEmpty;
  if (isEmpty) return;
  const hoje = dateToday();

  // Estoque atual (valor estimado pelo custo cadastrado vigente).
  const units = activeProducts.reduce((sum, product) => sum + (Number(product.quantidade) || 0), 0);
  const stockValue = roundMoney(activeProducts.reduce((sum, product) => (
    sum + roundMoney((Number(product.quantidade) || 0) * roundMoney(product.custo))
  ), 0));
  const zeroStock = activeProducts.filter((product) => (Number(product.quantidade) || 0) <= 0).length;
  $("#dash-products-count").textContent = String(activeProducts.length);
  $("#dash-units-count").textContent = `${units} ${units === 1 ? "unidade" : "unidades"} em estoque`;
  $("#dash-stock-value").textContent = money(stockValue);
  $("#dash-zero-stock").textContent = zeroStock === 0
    ? "Nenhum produto sem estoque."
    : `${zeroStock} ${zeroStock === 1 ? "produto está sem estoque." : "produtos estão sem estoque."}`;
  renderLowStock(activeProducts);
  renderRestock(reposicaoSugerida({ produtos: products, vendas: sales, devolucoes: saleReturns, hoje }));
  renderStale(produtosParados({ produtos: products, vendas: sales, entradas: entries, hoje }));

  // Vendas do período escolhido.
  const periodo = $("#dashboard-period").value;
  const { inicio, fim } = periodoAtual(periodo, hoje);
  const resumo = resumirPeriodo({ vendas: sales, devolucoes: saleReturns, inicio, fim });
  const countParts = [`${resumo.numeroVendas} ${resumo.numeroVendas === 1 ? "venda registrada" : "vendas registradas"}`];
  if (resumo.canceladas) countParts.push(`${resumo.canceladas} ${resumo.canceladas === 1 ? "cancelada (fora do cálculo)" : "canceladas (fora do cálculo)"}`);
  if (resumo.devolucoesDoPeriodo.length) countParts.push(`devoluções: −${money(resumo.devolvido)}`);

  $("#dash-revenue").textContent = money(resumo.faturamento);
  $("#dash-sales-count").textContent = countParts.join(" · ");
  $("#dash-gross").textContent = money(resumo.diferenca);
  $("#dash-gross-sub").textContent = resumo.margem === null
    ? "Preço cobrado menos o custo cadastrado na venda"
    : `Margem bruta de ${pct(resumo.margem)} · preço cobrado menos o custo da venda`;
  $("#dash-avg-ticket").textContent = resumo.ticketMedio === null ? "—" : money(resumo.ticketMedio);
  $("#dash-units-sold").textContent = String(resumo.unidades);
  $("#dash-units-sold-sub").textContent = resumo.unidadesDevolvidas
    ? `${resumo.unidadesVendidas} vendidas − ${resumo.unidadesDevolvidas} devolvidas`
    : "Unidades vendidas no período";
  const note = $("#dash-gross-note");
  note.hidden = resumo.vendasSemCusto === 0;
  note.textContent = resumo.vendasSemCusto === 0
    ? ""
    : (resumo.vendasSemCusto === 1
      ? "1 venda sem custo registrado (feita antes desse registro existir) não entrou no cálculo da diferença bruta."
      : `${resumo.vendasSemCusto} vendas sem custo registrado (feitas antes desse registro existir) não entraram no cálculo da diferença bruta.`);

  renderComparison(compararPeriodos({ periodo, hoje, vendas: sales, devolucoes: saleReturns, atual: resumo, dadosDesde: historyCutoff() }));
  renderBelowCost(resumo.vendasContadas);
  renderPaymentBreakdown(resumo.vendasContadas, resumo.devolucoesDoPeriodo);
  renderTopProducts(resumo.vendasContadas, resumo.devolucoesDoPeriodo);
  renderLostDemand();
  renderDailyChart();
}

export function initPainelUI({ switchTab }) {
  onEvent("#dashboard-period", "change", renderDashboard);
  onEvent("#dash-top-criterion", "change", renderDashboard);
  onEvent("#dashboard-daily-range", "change", renderDailyChart);
  onEvent("#dash-daily-chart", "click", (event) => {
    const bar = event.target.closest("[data-chart-index]");
    if (!bar) return;
    const item = dailySeries[Number(bar.dataset.chartIndex)];
    if (!item) return;
    document.querySelectorAll("#dash-daily-chart .chart-bar-wrap").forEach((element) => {
      element.classList.toggle("is-selected", element === bar);
    });
    $("#dash-daily-detail").textContent = `${formatDate(item.date)}: ${money(item.value)}`;
  });
  document.querySelectorAll("[data-shortcut]").forEach((button) => {
    button.addEventListener("click", () => switchTab(button.dataset.shortcut));
  });
}

export { renderDashboard };
