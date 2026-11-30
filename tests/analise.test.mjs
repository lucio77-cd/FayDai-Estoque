// Testes dos cálculos do Painel (js/analise.js). As contas dos casos foram feitas à mão e estão nos comentários.
import test from "node:test";
import assert from "node:assert/strict";
import {
  deslocarData, diasEntre, periodoAtual, periodoAnterior, variacaoPercentual, resumirPeriodo, compararPeriodos,
  rankingProdutos, vendasAbaixoDoCusto, produtosParados, reposicaoSugerida, agruparProcuras
} from "../js/analise.js?v=20261129-1";

const item = (produtoId, produtoNome, quantidade, precoUnitario, custoUnitario) => ({
  produtoId, produtoNome, quantidade, precoUnitario,
  ...(custoUnitario === undefined ? {} : { custoUnitario }),
  subtotal: Math.round(quantidade * precoUnitario * 100) / 100
});
const venda = (id, data, itens, extra = {}) => ({
  id, data, itens, total: itens.reduce((soma, linha) => soma + linha.subtotal, 0), ...extra
});

// ---------- datas e períodos ----------
test("deslocarData e diasEntre atravessam mês e ano", () => {
  assert.equal(deslocarData("2026-03-01", -1), "2026-02-28");
  assert.equal(deslocarData("2026-01-01", -1), "2025-12-31");
  assert.equal(deslocarData("2026-11-29", 5), "2026-12-04");
  assert.equal(diasEntre("2026-09-15", "2026-11-29"), 75);
  assert.equal(diasEntre("2026-11-29", "2026-11-29"), 0);
});

test("períodos atuais: hoje, 7 dias, mês e tudo", () => {
  assert.deepEqual(periodoAtual("today", "2026-11-29"), { inicio: "2026-11-29", fim: "2026-11-29" });
  assert.deepEqual(periodoAtual("week", "2026-11-29"), { inicio: "2026-11-23", fim: "2026-11-29" });
  assert.deepEqual(periodoAtual("month", "2026-11-29"), { inicio: "2026-11-01", fim: "2026-11-29" });
  assert.equal(periodoAtual("all", "2026-11-29").inicio, null);
});

test("períodos anteriores têm o mesmo tamanho e tratam virada de mês e ano", () => {
  assert.deepEqual(periodoAnterior("today", "2026-11-29"), { inicio: "2026-11-28", fim: "2026-11-28", rotulo: "ontem" });
  const semana = periodoAnterior("week", "2026-11-29");
  assert.equal(semana.inicio, "2026-11-16");
  assert.equal(semana.fim, "2026-11-22");
  assert.equal(diasEntre(semana.inicio, semana.fim), 6); // 7 dias, como a semana atual
  assert.deepEqual(periodoAnterior("month", "2026-11-29"), { inicio: "2026-10-01", fim: "2026-10-29", rotulo: "o mesmo período do mês anterior" });
  assert.equal(periodoAnterior("month", "2026-03-31").fim, "2026-02-28"); // fevereiro não tem dia 31
  assert.equal(periodoAnterior("month", "2026-01-15").inicio, "2025-12-01");
  assert.equal(periodoAnterior("all", "2026-11-29"), null);
});

test("variacaoPercentual: uma casa decimal e sem base devolve null", () => {
  assert.equal(variacaoPercentual(125, 100), 25);
  assert.equal(variacaoPercentual(80, 100), -20);
  assert.equal(variacaoPercentual(100, 300), -66.7);
  assert.equal(variacaoPercentual(10, 0), null);
  assert.equal(variacaoPercentual(10, null), null);
  assert.equal(variacaoPercentual(10, -5), null);
});

// ---------- resumo do período ----------
// 10/11: v1 = 2 un. de p1 (10, custo 6) + 1 un. de p2 (30, custo 20) = R$ 50, diferença 2*4 + 1*10 = 18.
//        v2 = 1 un. de p1 (10) sem custo gravado = R$ 10.   v3 cancelada (R$ 99) fica de fora.
//        devolução de 1 un. de p1 (R$ 10, diferença 4).    v4 é do dia 09/11 (fora do período).
const vendasBase = [
  venda("v1", "2026-11-10", [item("p1", "Capa", 2, 10, 6), item("p2", "Fone", 1, 30, 20)]),
  venda("v2", "2026-11-10", [item("p1", "Capa", 1, 10)]),
  { ...venda("v3", "2026-11-10", [item("p1", "Capa", 9, 11, 6)]), status: "cancelada" },
  venda("v4", "2026-11-09", [item("p1", "Capa", 1, 10, 6)])
];
const devolucaoBase = { id: "d1", data: "2026-11-10", vendaId: "v1", totalDevolvido: 10, itens: [item("p1", "Capa", 1, 10, 6)] };

test("resumirPeriodo: faturamento, margem, ticket e unidades líquidos de devolução", () => {
  const resumo = resumirPeriodo({ vendas: vendasBase, devolucoes: [devolucaoBase], inicio: "2026-11-10", fim: "2026-11-10" });
  assert.equal(resumo.numeroVendas, 2);
  assert.equal(resumo.canceladas, 1);
  assert.equal(resumo.faturamentoBruto, 60);
  assert.equal(resumo.devolvido, 10);
  assert.equal(resumo.faturamento, 50);
  assert.equal(resumo.diferenca, 14);        // 18 − 4
  assert.equal(resumo.margem, 35);           // 14 ÷ (50 − 10) = 35%
  assert.equal(resumo.ticketMedio, 25);      // 50 ÷ 2 vendas
  assert.equal(resumo.unidadesVendidas, 4);
  assert.equal(resumo.unidades, 3);
  assert.equal(resumo.vendasSemCusto, 1);    // v2
});

test("resumirPeriodo aceita 'tudo' (sem início) e período sem vendas", () => {
  assert.equal(resumirPeriodo({ vendas: vendasBase, devolucoes: [], inicio: null, fim: "2026-11-30" }).numeroVendas, 3);
  const vazio = resumirPeriodo({ vendas: vendasBase, devolucoes: [], inicio: "2026-12-01", fim: "2026-12-01" });
  assert.equal(vazio.faturamento, 0);
  assert.equal(vazio.ticketMedio, null);
  assert.equal(vazio.margem, null);
});

test("venda antiga sem itens entra no faturamento, mas não na margem", () => {
  const antiga = { id: "x", data: "2026-11-10", total: 40, produtoNome: "Capa", quantidade: 2, precoUnitario: 20 };
  const resumo = resumirPeriodo({ vendas: [antiga], devolucoes: [], inicio: "2026-11-10", fim: "2026-11-10" });
  assert.equal(resumo.faturamento, 40);
  assert.equal(resumo.diferenca, 0);
  assert.equal(resumo.margem, null);
  assert.equal(resumo.vendasSemCusto, 1);
});

// ---------- comparativo ----------
test("compararPeriodos: variação contra ontem e 'sem base' quando o anterior é zero", () => {
  const vendas = [venda("a", "2026-11-09", [item("p1", "Capa", 10, 10, 6)]), venda("b", "2026-11-10", [item("p1", "Capa", 12, 10, 6), item("p2", "Fone", 1, 5, 2)])];
  const atual = resumirPeriodo({ vendas, devolucoes: [], inicio: "2026-11-10", fim: "2026-11-10" });
  const comparativo = compararPeriodos({ periodo: "today", hoje: "2026-11-10", vendas, devolucoes: [], atual });
  assert.equal(comparativo.rotulo, "ontem");
  assert.equal(comparativo.faturamento.anterior, 100);
  assert.equal(comparativo.faturamento.variacao, 25);   // 125 contra 100
  assert.equal(comparativo.numeroVendas.variacao, 0);   // 1 venda contra 1
  const semBase = compararPeriodos({ periodo: "today", hoje: "2026-11-10", vendas: [vendas[1]], devolucoes: [], atual });
  assert.equal(semBase.faturamento.variacao, null);
  assert.equal(compararPeriodos({ periodo: "all", hoje: "2026-11-10", vendas, devolucoes: [], atual }), null);
});

test("compararPeriodos não compara com dias que o histórico carregado não cobre", () => {
  const vendas = [venda("b", "2026-11-10", [item("p1", "Capa", 1, 10, 6)])];
  const atual = resumirPeriodo({ vendas, devolucoes: [], inicio: "2026-11-10", fim: "2026-11-10" });
  const resultado = compararPeriodos({ periodo: "today", hoje: "2026-11-10", vendas, devolucoes: [], atual, dadosDesde: "2026-11-10" });
  assert.equal(resultado.disponivel, false);
});

// ---------- ranking ----------
test("ranking por unidades e por lucro mostram produtos diferentes", () => {
  const vendas = [venda("a", "2026-11-10", [item("capa", "Capinha", 10, 5, 4.5), item("tela", "Tela", 2, 100, 60)])];
  const devolucoes = [{ id: "d", data: "2026-11-10", itens: [item("capa", "Capinha", 1, 5, 4.5)] }];
  const porUnidades = rankingProdutos({ vendasContadas: vendas, devolucoes, criterio: "unidades" });
  assert.deepEqual(porUnidades.map((linha) => [linha.nome, linha.unidades]), [["Capinha", 9], ["Tela", 2]]);
  const porLucro = rankingProdutos({ vendasContadas: vendas, devolucoes, criterio: "lucro" });
  assert.deepEqual(porLucro.map((linha) => [linha.nome, linha.lucro]), [["Tela", 80], ["Capinha", 4.5]]); // 9 × 0,50
});

test("ranking por lucro ignora produto sem custo gravado e produto sem lucro", () => {
  const vendas = [venda("a", "2026-11-10", [item("x", "Sem custo", 5, 10), item("y", "No custo", 3, 10, 10), item("z", "Com lucro", 1, 10, 4)])];
  const porLucro = rankingProdutos({ vendasContadas: vendas, devolucoes: [], criterio: "lucro" });
  assert.deepEqual(porLucro.map((linha) => linha.nome), ["Com lucro"]);
  assert.equal(rankingProdutos({ vendasContadas: [], devolucoes: [] }).length, 0);
});

test("ranking limita a 5 e respeita o limite informado", () => {
  const itens = Array.from({ length: 8 }, (_, i) => item(`p${i}`, `Produto ${i}`, i + 1, 10, 5));
  const vendas = [venda("a", "2026-11-10", itens)];
  assert.equal(rankingProdutos({ vendasContadas: vendas, devolucoes: [] }).length, 5);
  assert.equal(rankingProdutos({ vendasContadas: vendas, devolucoes: [], limite: 3 })[0].nome, "Produto 7");
});

// ---------- vendas abaixo do custo ----------
test("vendasAbaixoDoCusto soma o prejuízo estimado e ignora preço igual ou acima do custo", () => {
  const vendas = [
    venda("a", "2026-11-10", [item("p1", "Capa", 3, 5, 8), item("p2", "Fone", 1, 20, 20)]), // 3 × (8 − 5) = 9
    venda("b", "2026-11-11", [item("p3", "Tela", 1, 50, 80), item("p4", "Sem custo", 1, 1)]) // 30
  ];
  const resultado = vendasAbaixoDoCusto(vendas);
  assert.equal(resultado.numeroVendas, 2);
  assert.equal(resultado.prejuizoTotal, 39);
  assert.deepEqual(resultado.itens.map((linha) => linha.nome), ["Tela", "Capa"]); // maior prejuízo primeiro
  assert.equal(vendasAbaixoDoCusto([]).itens.length, 0);
});

// ---------- produtos parados ----------
const HOJE = "2026-11-29"; // 30 dias antes = 2026-10-30
const produto = (id, nome, quantidade, custo, extra = {}) => ({ id, nome, quantidade, custo, ...extra });

test("produtos parados: lista por dinheiro parado e respeita as exceções", () => {
  const vendas = [
    venda("a", "2026-09-01", [item("pB", "B", 1, 10, 5)]),
    venda("b", "2026-09-15", [item("pB", "B", 1, 10, 5)]),
    venda("c", "2026-11-20", [item("pA", "A", 1, 10, 5)])
  ];
  const produtos = [
    produto("pA", "A (vendeu há pouco)", 9, 10),
    produto("pB", "B (parado)", 5, 10),                                   // R$ 50, última venda há 75 dias
    produto("pC", "C (nunca vendeu)", 2, 100, { criadoEmData: "2026-08-01" }), // R$ 200
    produto("pD", "D (chegou mercadoria)", 4, 10),
    produto("pE", "E (cadastrado há pouco)", 4, 10, { criadoEmData: "2026-11-20" }),
    produto("pF", "F (arquivado)", 4, 10, { arquivado: true }),
    produto("pG", "G (sem estoque)", 0, 10)
  ];
  const entradas = [{ produtoId: "pD", data: "2026-11-10" }];
  const resultado = produtosParados({ produtos, vendas, entradas, hoje: HOJE });
  assert.equal(resultado.disponivel, true);
  assert.deepEqual(resultado.itens.map((linha) => linha.produto.id), ["pC", "pB"]);
  assert.equal(resultado.itens[0].valorParado, 200);
  assert.equal(resultado.itens[0].diasSemVenda, null);
  assert.equal(resultado.itens[1].diasSemVenda, 75);
  assert.equal(resultado.valorTotal, 250);
});

test("produtos parados só aparece quando o histórico cobre o período inteiro", () => {
  const vendas = [venda("a", "2026-11-10", [item("p1", "A", 1, 10, 5)])];
  const resultado = produtosParados({ produtos: [produto("p1", "A", 5, 10)], vendas, entradas: [], hoje: HOJE });
  assert.equal(resultado.disponivel, false);
  assert.equal(produtosParados({ produtos: [], vendas: [], entradas: [], hoje: HOJE }).disponivel, false);
});

test("venda cancelada não tira o produto da lista de parados", () => {
  const vendas = [
    venda("a", "2026-09-01", [item("p1", "A", 1, 10, 5)]),
    { ...venda("b", "2026-11-25", [item("p1", "A", 1, 10, 5)]), status: "cancelada" }
  ];
  const resultado = produtosParados({ produtos: [produto("p1", "A", 5, 10)], vendas, entradas: [], hoje: HOJE });
  assert.equal(resultado.itens.length, 1);
  assert.equal(resultado.itens[0].diasSemVenda, 89);
});

// ---------- reposição pelo ritmo ----------
// Vendas desde 01/11: janela de 29 dias até 29/11.
test("reposição: dias de estoque, quantidade sugerida e ordem por urgência", () => {
  const vendas = [venda("a", "2026-11-01", [
    item("p1", "Capa", 29, 10, 5),   // 1 por dia
    item("p2", "Película", 58, 10, 5), // 2 por dia
    item("p3", "Cabo", 29, 10, 5),
    item("p4", "Raro", 2, 10, 5),    // vendeu pouco: ruído
    item("p5", "Devolvido", 5, 10, 5)
  ])];
  const devolucoes = [{ id: "d", data: "2026-11-05", itens: [item("p5", "Devolvido", 3, 10, 5)] }]; // sobra 2 unidades
  const produtos = [
    produto("p1", "Capa", 3, 5),        // 3 dias de estoque; sugere ceil(1 × 14 − 3) = 11
    produto("p2", "Película", 0, 5),    // acabou: 0 dias; sugere 28
    produto("p3", "Cabo", 100, 5),      // 100 dias: não alerta
    produto("p4", "Raro", 0, 5),
    produto("p5", "Devolvido", 0, 5)
  ];
  const resultado = reposicaoSugerida({ produtos, vendas, devolucoes, hoje: HOJE });
  assert.equal(resultado.disponivel, true);
  assert.equal(resultado.janela, 29);
  assert.deepEqual(resultado.itens.map((linha) => linha.produto.id), ["p2", "p1"]);
  assert.equal(resultado.itens[0].sugerido, 28);
  assert.equal(resultado.itens[1].sugerido, 11);
  assert.equal(Math.round(resultado.itens[1].diasDeEstoque), 3);
});

test("reposição: sem pelo menos 7 dias de vendas, não sugere nada", () => {
  const vendas = [venda("a", "2026-11-25", [item("p1", "Capa", 20, 10, 5)])];
  assert.equal(reposicaoSugerida({ produtos: [produto("p1", "Capa", 0, 5)], vendas, hoje: HOJE }).disponivel, false);
  assert.equal(reposicaoSugerida({ produtos: [], vendas: [], hoje: HOJE }).disponivel, false);
});

test("reposição ignora produto arquivado e venda cancelada", () => {
  const vendas = [
    venda("a", "2026-11-01", [item("p1", "Arquivado", 30, 10, 5)]),
    { ...venda("b", "2026-11-01", [item("p2", "Cancelada", 30, 10, 5)]), status: "cancelada" },
    venda("c", "2026-11-01", [item("p3", "Normal", 30, 10, 5)])
  ];
  const produtos = [produto("p1", "Arquivado", 0, 5, { arquivado: true }), produto("p2", "Cancelada", 0, 5), produto("p3", "Normal", 0, 5)];
  const resultado = reposicaoSugerida({ produtos, vendas, hoje: HOJE });
  assert.deepEqual(resultado.itens.map((linha) => linha.produto.id), ["p3"]);
});

// ---------- procuras sem estoque ----------
test("agruparProcuras junta textos iguais sem diferenciar maiúsculas, acentos ou espaços", () => {
  const procuras = [
    { descricao: "Carregador  USB-C ", data: "2026-11-20", dataHora: "2026-11-20 10:00" },
    { descricao: "carregador usb-c", data: "2026-11-25", dataHora: "2026-11-25 09:00" },
    { descricao: "Película 3D", data: "2026-11-21", dataHora: "2026-11-21 15:00" },
    { descricao: "pelicula 3d", data: "2026-11-22", dataHora: "2026-11-22 15:00" },
    { descricao: "Película 3D", data: "2026-11-23", dataHora: "2026-11-23 15:00" },
    { descricao: "   ", data: "2026-11-24", dataHora: "2026-11-24 15:00" }
  ];
  const resultado = agruparProcuras(procuras);
  assert.equal(resultado.totalProdutos, 2);
  assert.equal(resultado.totalPedidos, 5);
  assert.deepEqual(resultado.itens.map((linha) => [linha.nome, linha.vezes]), [["Película 3D", 3], ["carregador usb-c", 2]]);
  assert.equal(resultado.itens[1].ultima, "2026-11-25");
  assert.equal(agruparProcuras([]).itens.length, 0);
  assert.equal(agruparProcuras(procuras, 1).itens.length, 1);
});
