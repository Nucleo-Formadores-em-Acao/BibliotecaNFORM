const API_URL = "https://script.google.com/a/macros/escola.pr.gov.br/s/AKfycbx-jTTd6g1WgXRyK-BiVqXCHOa2Plo0sEYsV9lgi3qucM5AIUIcYChhB2JInkTj14m7lQ/exec";
const WHATSAPP_NUMERO = "554133401607";
const STORAGE_KEY = "biblioteca_sacola_v1";

let todosExemplares = [];
let livrosCatalogo = [];
let sacola = carregarSacolaStorage();

const listaEl = document.getElementById("lista-livros");
const buscaEl = document.getElementById("campo-busca");
const statusEl = document.getElementById("filtro-status");

const btnAbrirSacola = document.getElementById("btn-abrir-sacola");
const btnFecharSacola = document.getElementById("btn-fechar-sacola");
const sacolaOverlay = document.getElementById("sacola-overlay");
const sacolaDrawer = document.getElementById("sacola-drawer");
const sacolaItensEl = document.getElementById("sacola-itens");
const sacolaRodapeEl = document.getElementById("sacola-rodape");
const contadorSacolaEl = document.getElementById("contador-sacola");
const btnEnviarWhatsApp = document.getElementById("btn-enviar-whatsapp");
const btnLimparSacola = document.getElementById("btn-limpar-sacola");

document.addEventListener("DOMContentLoaded", carregarCatalogo);
buscaEl.addEventListener("input", aplicarFiltros);
statusEl.addEventListener("change", aplicarFiltros);

btnAbrirSacola.addEventListener("click", abrirSacola);
btnFecharSacola.addEventListener("click", fecharSacola);
sacolaOverlay.addEventListener("click", fecharSacola);
btnEnviarWhatsApp.addEventListener("click", enviarPedidoWhatsApp);
btnLimparSacola.addEventListener("click", limparSacola);

// Delegação de cliques nos cards de livros
listaEl.addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao) return;

  const chave = botao.getAttribute("data-chave");
  const acao = botao.getAttribute("data-acao");

  if (acao === "adicionar") {
    adicionarNaSacola(chave);
  } else if (acao === "abrir-sacola") {
    abrirSacola();
  }
});

// Delegação de cliques dentro da gaveta da sacola
sacolaItensEl.addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao) return;

  const chave = botao.getAttribute("data-chave");
  const acao = botao.getAttribute("data-acao");

  if (acao === "aumentar") alterarQuantidade(chave, 1);
  if (acao === "diminuir") alterarQuantidade(chave, -1);
  if (acao === "remover") removerDaSacola(chave);
});

function carregarSacolaStorage() {
  try {
    const salvo = localStorage.getItem(STORAGE_KEY);
    return salvo ? JSON.parse(salvo) : [];
  } catch {
    return [];
  }
}

function salvarSacolaStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sacola));
}

async function carregarCatalogo() {
  try {
    const resposta = await fetch(API_URL);
    if (!resposta.ok) {
      throw new Error(`Erro HTTP: ${resposta.status}`);
    }

    const dados = await resposta.json();
    if (dados.erro) {
      throw new Error(dados.erro);
    }

    todosExemplares = dados;
    livrosCatalogo = agruparPorTitulo(todosExemplares);
    sincronizarSacolaComEstoque();
    atualizarContadores(todosExemplares);
    atualizarInterfaceSacola();
    aplicarFiltros();
  } catch (erro) {
    console.error("Erro ao carregar acervo:", erro);
    listaEl.innerHTML = `
      <div class="mensagem-estado">
        <strong>Não foi possível carregar o acervo no momento.</strong><br>
        Verifique se a implantação do Apps Script está liberada para "Qualquer pessoa".
      </div>
    `;
  }
}

function atualizarContadores(exemplares) {
  const disponiveis = exemplares.filter(l => l.status === "Disponível").length;
  const emprestados = exemplares.filter(l => l.status === "Emprestado").length;

  document.getElementById("total-disponiveis").textContent = disponiveis;
  document.getElementById("total-emprestados").textContent = emprestados;
}

function normalizarTexto(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function agruparPorTitulo(exemplares) {
  const mapa = new Map();

  exemplares.forEach(item => {
    const chave = normalizarTexto(item.titulo);

    if (!mapa.has(chave)) {
      mapa.set(chave, {
        chave,
        titulo: item.titulo,
        disponiveis: 0,
        emprestados: 0,
        codigos: new Set(),
        isbns: new Set()
      });
    }

    const grupo = mapa.get(chave);

    if (item.status === "Disponível") {
      grupo.disponiveis += 1;
    } else {
      grupo.emprestados += 1;
    }

    if (item.codLivro) grupo.codigos.add(item.codLivro);
    if (item.isbn) grupo.isbns.add(item.isbn);
  });

  return Array.from(mapa.values()).map(grupo => ({
    chave: grupo.chave,
    titulo: grupo.titulo,
    disponiveis: grupo.disponiveis,
    emprestados: grupo.emprestados,
    status: grupo.disponiveis > 0 ? "Disponível" : "Emprestado",
    codigos: Array.from(grupo.codigos).join(", "),
    isbns: Array.from(grupo.isbns).join(", ")
  }));
}

// Garante que a sacola salva nunca ultrapasse a quantidade disponível atual
function sincronizarSacolaComEstoque() {
  const mapaEstoque = new Map(livrosCatalogo.map(l => [l.chave, l]));
  sacola = sacola
    .map(item => {
      const livroAtual = mapaEstoque.get(item.chave);
      if (!livroAtual || livroAtual.disponiveis <= 0) return null;
      return {
        chave: livroAtual.chave,
        titulo: livroAtual.titulo,
        codigos: livroAtual.codigos,
        quantidade: Math.min(item.quantidade, livroAtual.disponiveis)
      };
    })
    .filter(Boolean);

  salvarSacolaStorage();
}

function adicionarNaSacola(chave) {
  const livro = livrosCatalogo.find(l => l.chave === chave);
  if (!livro || livro.disponiveis <= 0) return;

  const existente = sacola.find(item => item.chave === chave);
  if (existente) {
    if (existente.quantidade < livro.disponiveis) {
      existente.quantidade += 1;
    }
  } else {
    sacola.push({
      chave: livro.chave,
      titulo: livro.titulo,
      codigos: livro.codigos,
      quantidade: 1
    });
  }

  salvarSacolaStorage();
  atualizarInterfaceSacola();
  aplicarFiltros();
}

function alterarQuantidade(chave, delta) {
  const livro = livrosCatalogo.find(l => l.chave === chave);
  const index = sacola.findIndex(item => item.chave === chave);
  if (index === -1) return;

  const novaQtd = sacola[index].quantidade + delta;
  const maxDisponivel = livro ? livro.disponiveis : 1;

  if (novaQtd <= 0) {
    sacola.splice(index, 1);
  } else {
    sacola[index].quantidade = Math.min(novaQtd, maxDisponivel);
  }

  salvarSacolaStorage();
  atualizarInterfaceSacola();
  aplicarFiltros();
}

function removerDaSacola(chave) {
  sacola = sacola.filter(item => item.chave !== chave);
  salvarSacolaStorage();
  atualizarInterfaceSacola();
  aplicarFiltros();
}

function limparSacola() {
  sacola = [];
  salvarSacolaStorage();
  atualizarInterfaceSacola();
  aplicarFiltros();
}

function abrirSacola() {
  sacolaOverlay.classList.add("ativo");
  sacolaDrawer.classList.add("ativo");
  sacolaDrawer.setAttribute("aria-hidden", "false");
}

function fecharSacola() {
  sacolaOverlay.classList.remove("ativo");
  sacolaDrawer.classList.remove("ativo");
  sacolaDrawer.setAttribute("aria-hidden", "true");
}

function atualizarInterfaceSacola() {
  const totalItens = sacola.reduce((soma, item) => soma + item.quantidade, 0);
  contadorSacolaEl.textContent = totalItens;

  if (sacola.length === 0) {
    sacolaItensEl.innerHTML = `<p class="sacola-vazia">Sua sacola está vazia. Adicione livros disponíveis do catálogo.</p>`;
    sacolaRodapeEl.classList.add("oculto");
    return;
  }

  sacolaRodapeEl.classList.remove("oculto");

  sacolaItensEl.innerHTML = sacola.map(item => {
    const livroAtual = livrosCatalogo.find(l => l.chave === item.chave);
    const maxDisponivel = livroAtual ? livroAtual.disponiveis : item.quantidade;

    return `
      <div class="sacola-item">
        <div class="sacola-item-topo">
          <span class="sacola-item-titulo">${escaparHTML(item.titulo)}</span>
          <button type="button" class="btn-remover-item" data-acao="remover" data-chave="${escaparHTML(item.chave)}">Remover</button>
        </div>
        ${item.codigos ? `<div class="sacola-item-sub">Cód: ${escaparHTML(item.codigos)}</div>` : ""}
        <div class="sacola-qtd-controles">
          <button type="button" class="btn-qtd" data-acao="diminuir" data-chave="${escaparHTML(item.chave)}" aria-label="Diminuir quantidade">-</button>
          <span class="qtd-valor">${item.quantidade}</span>
          <button type="button" class="btn-qtd" data-acao="aumentar" data-chave="${escaparHTML(item.chave)}" ${item.quantidade >= maxDisponivel ? "disabled" : ""} aria-label="Aumentar quantidade">+</button>
          <span class="qtd-limite">(${maxDisponivel} ${maxDisponivel === 1 ? "disponível" : "disponíveis"})</span>
        </div>
      </div>
    `;
  }).join("");
}

function enviarPedidoWhatsApp() {
  if (sacola.length === 0) return;

  const nome = document.getElementById("leitor-nome").value.trim();
  const turma = document.getElementById("leitor-turma").value.trim();

  const listaFormatada = sacola.map((item, idx) => {
    const codTexto = item.codigos ? ` (Cód: ${item.codigos})` : "";
    const qtdTexto = item.quantidade > 1 ? ` — ${item.quantidade} unidades` : "";
    return `${idx + 1}. *${item.titulo}*${codTexto}${qtdTexto}`;
  }).join("\n");

  let mensagem = `Olá! Vi no catálogo online e gostaria de solicitar o empréstimo dos seguintes livros:\n\n${listaFormatada}`;

  if (nome || turma) {
    mensagem += "\n";
    if (nome) mensagem += `\n*Nome:* ${nome}`;
    if (turma) mensagem += `\n*Turma:* ${turma}`;
  }

  const url = `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(mensagem)}`;
  window.open(url, "_blank", "noopener");
}

function aplicarFiltros() {
  const termo = normalizarTexto(buscaEl.value);
  const statusSelecionado = statusEl.value;

  const exemplaresFiltrados = todosExemplares.filter(item => {
    const textoBuscavel = normalizarTexto(
      `${item.titulo} ${item.codLivro} ${item.isbn}`
    );
    return !termo || textoBuscavel.includes(termo);
  });

  const livrosAgrupados = agruparPorTitulo(exemplaresFiltrados);

  const resultadoFinal = livrosAgrupados.filter(livro => {
    return statusSelecionado === "todos" || livro.status === statusSelecionado;
  });

  resultadoFinal.sort((a, b) => {
    const aIndisponivel = a.disponiveis === 0 ? 1 : 0;
    const bIndisponivel = b.disponiveis === 0 ? 1 : 0;
    return aIndisponivel - bIndisponivel;
  });

  renderizarLivros(resultadoFinal);
}

function escaparHTML(texto) {
  const div = document.createElement("div");
  div.textContent = texto;
  return div.innerHTML;
}

function renderizarLivros(livros) {
  if (livros.length === 0) {
    listaEl.innerHTML = `<div class="mensagem-estado">Nenhum livro encontrado com os filtros atuais.</div>`;
    return;
  }

  listaEl.innerHTML = livros.map(livro => {
    const disponivel = livro.status === "Disponível";
    const classeBadge = disponivel ? "disponivel" : "emprestado";
    const classeCard = disponivel ? "" : "indisponivel";

    const itemNaSacola = sacola.find(item => item.chave === livro.chave);

    const textoDisp = `${livro.disponiveis} ${livro.disponiveis === 1 ? "disponível" : "disponíveis"}`;
    const textoEmp = `${livro.emprestados} ${livro.emprestados === 1 ? "emprestado" : "emprestados"}`;

    const detalheISBN = livro.isbns
      ? `<ul class="detalhes-livro"><li><strong>ISBN:</strong> ${escaparHTML(livro.isbns)}</li></ul>`
      : "";

    let botaoAcao = "";
    if (!disponivel) {
      botaoAcao = `<span class="btn-acao btn-indisponivel">Todas as unidades emprestadas</span>`;
    } else if (itemNaSacola) {
      botaoAcao = `<button type="button" class="btn-acao btn-na-sacola" data-acao="abrir-sacola" data-chave="${escaparHTML(livro.chave)}">✓ Na sacola (${itemNaSacola.quantidade}) — Ver sacola</button>`;
    } else {
      botaoAcao = `<button type="button" class="btn-acao btn-adicionar" data-acao="adicionar" data-chave="${escaparHTML(livro.chave)}">+ Adicionar à sacola</button>`;
    }

    return `
      <article class="card-livro ${classeCard}">
        <div>
          <div class="card-topo">
            <span class="badge ${classeBadge}">${escaparHTML(livro.status)}</span>
            ${livro.codigos ? `<span class="codigo-tag">Cód: ${escaparHTML(livro.codigos)}</span>` : ""}
          </div>
          <h2 class="titulo-livro">${escaparHTML(livro.titulo)}</h2>
          <div class="contagem-exemplares">
            <span class="tag-contagem disp">${textoDisp}</span>
            <span class="tag-contagem emp">${textoEmp}</span>
          </div>
          ${detalheISBN}
        </div>
        ${botaoAcao}
      </article>
    `;
  }).join("");
}
