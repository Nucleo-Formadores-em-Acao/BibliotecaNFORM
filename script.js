const API_URL = "https://script.google.com/a/macros/escola.pr.gov.br/s/AKfycbx-jTTd6g1WgXRyK-BiVqXCHOa2Plo0sEYsV9lgi3qucM5AIUIcYChhB2JInkTj14m7lQ/exec";
const WHATSAPP_NUMERO = "5541997219315";

let todosOsLivros = [];

const listaEl = document.getElementById("lista-livros");
const buscaEl = document.getElementById("campo-busca");
const statusEl = document.getElementById("filtro-status");
const unidadeEl = document.getElementById("filtro-unidade");

document.addEventListener("DOMContentLoaded", carregarCatalogo);
buscaEl.addEventListener("input", aplicarFiltros);
statusEl.addEventListener("change", aplicarFiltros);
unidadeEl.addEventListener("change", aplicarFiltros);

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

    todosOsLivros = dados;
    atualizarContadores(todosOsLivros);
    preencherFiltroUnidades(todosOsLivros);
    renderizarLivros(todosOsLivros);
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

function atualizarContadores(livros) {
  const disponiveis = livros.filter(l => l.status === "Disponível").length;
  const emprestados = livros.filter(l => l.status === "Emprestado").length;

  document.getElementById("total-livros").textContent = livros.length;
  document.getElementById("total-disponiveis").textContent = disponiveis;
  document.getElementById("total-emprestados").textContent = emprestados;
}

function preencherFiltroUnidades(livros) {
  const unidades = [...new Set(livros.map(l => l.unidade).filter(Boolean))].sort();
  unidades.forEach(unidade => {
    const option = document.createElement("option");
    option.value = unidade;
    option.textContent = `Unidade: ${unidade}`;
    unidadeEl.appendChild(option);
  });
}

function normalizarTexto(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function aplicarFiltros() {
  const termo = normalizarTexto(buscaEl.value.trim());
  const statusSelecionado = statusEl.value;
  const unidadeSelecionada = unidadeEl.value;

  const filtrados = todosOsLivros.filter(livro => {
    const bateStatus = statusSelecionado === "todos" || livro.status === statusSelecionado;
    const bateUnidade = unidadeSelecionada === "todas" || livro.unidade === unidadeSelecionada;

    const textoBuscavel = normalizarTexto(
      `${livro.titulo} ${livro.codLivro} ${livro.cdu} ${livro.patrimonio} ${livro.isbn} ${livro.unidade}`
    );
    const bateBusca = !termo || textoBuscavel.includes(termo);

    return bateStatus && bateUnidade && bateBusca;
  });

  renderizarLivros(filtrados);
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

    const itensDetalhes = [
      livro.cdu ? `<li><strong>CDU:</strong> ${escaparHTML(livro.cdu)}</li>` : "",
      livro.patrimonio ? `<li><strong>Patrimônio:</strong> ${escaparHTML(livro.patrimonio)}</li>` : "",
      livro.isbn ? `<li><strong>ISBN:</strong> ${escaparHTML(livro.isbn)}</li>` : "",
      livro.unidade ? `<li><strong>Unidade:</strong> ${escaparHTML(livro.unidade)}</li>` : ""
    ].filter(Boolean).join("");

    const mensagemWhats = encodeURIComponent(
      `Olá! Vi no catálogo online e gostaria de solicitar o empréstimo do livro "${livro.titulo}"` +
      (livro.codLivro ? ` (Cód: ${livro.codLivro})` : "") + "."
    );

    const botaoAcao = disponivel
      ? `<a class="btn-acao btn-whatsapp" href="https://wa.me/${WHATSAPP_NUMERO}?text=${mensagemWhats}" target="_blank" rel="noopener">Solicitar via WhatsApp</a>`
      : `<span class="btn-acao btn-indisponivel">Indisponível no momento</span>`;

    return `
      <article class="card-livro">
        <div>
          <div class="card-topo">
            <span class="badge ${classeBadge}">${escaparHTML(livro.status)}</span>
            ${livro.codLivro ? `<span class="codigo-tag">Cód: ${escaparHTML(livro.codLivro)}</span>` : ""}
          </div>
          <h2 class="titulo-livro">${escaparHTML(livro.titulo)}</h2>
          ${itensDetalhes ? `<ul class="detalhes-livro">${itensDetalhes}</ul>` : ""}
        </div>
        ${botaoAcao}
      </article>
    `;
  }).join("");
}
