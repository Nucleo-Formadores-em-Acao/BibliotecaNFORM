const API_URL = "https://script.google.com/a/macros/escola.pr.gov.br/s/AKfycbx-jTTd6g1WgXRyK-BiVqXCHOa2Plo0sEYsV9lgi3qucM5AIUIcYChhB2JInkTj14m7lQ/exec";
const WHATSAPP_NUMERO = "5541997219315";

let todosExemplares = [];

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

    todosExemplares = dados;
    atualizarContadores(todosExemplares);
    preencherFiltroUnidades(todosExemplares);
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

  document.getElementById("total-livros").textContent = exemplares.length;
  document.getElementById("total-disponiveis").textContent = disponiveis;
  document.getElementById("total-emprestados").textContent = emprestados;
}

function preencherFiltroUnidades(exemplares) {
  const unidades = [...new Set(exemplares.map(l => l.unidade).filter(Boolean))].sort();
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
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function agruparPorTitulo(exemplares) {
  const mapa = new Map();

  exemplares.forEach(item => {
    const chave = normalizarTexto(item.titulo);

    if (!mapa.has(chave)) {
      mapa.set(chave, {
        titulo: item.titulo,
        total: 0,
        disponiveis: 0,
        emprestados: 0,
        codigos: new Set(),
        cdus: new Set(),
        patrimonios: new Set(),
        isbns: new Set(),
        unidades: new Set()
      });
    }

    const grupo = mapa.get(chave);
    grupo.total += 1;

    if (item.status === "Disponível") {
      grupo.disponiveis += 1;
    } else {
      grupo.emprestados += 1;
    }

    if (item.codLivro) grupo.codigos.add(item.codLivro);
    if (item.cdu) grupo.cdus.add(item.cdu);
    if (item.patrimonio) grupo.patrimonios.add(item.patrimonio);
    if (item.isbn) grupo.isbns.add(item.isbn);
    if (item.unidade) grupo.unidades.add(item.unidade);
  });

  return Array.from(mapa.values()).map(grupo => ({
    titulo: grupo.titulo,
    total: grupo.total,
    disponiveis: grupo.disponiveis,
    emprestados: grupo.emprestados,
    // Só fica "Emprestado" se NENHUMA unidade estiver disponível
    status: grupo.disponiveis > 0 ? "Disponível" : "Emprestado",
    codigos: Array.from(grupo.codigos).join(", "),
    cdus: Array.from(grupo.cdus).join(", "),
    patrimonios: Array.from(grupo.patrimonios).join(", "),
    isbns: Array.from(grupo.isbns).join(", "),
    unidades: Array.from(grupo.unidades).join(", ")
  }));
}

function aplicarFiltros() {
  const termo = normalizarTexto(buscaEl.value);
  const statusSelecionado = statusEl.value;
  const unidadeSelecionada = unidadeEl.value;

  // 1. Filtra os exemplares individuais por unidade e termo de busca
  const exemplaresFiltrados = todosExemplares.filter(item => {
    const bateUnidade = unidadeSelecionada === "todas" || item.unidade === unidadeSelecionada;

    const textoBuscavel = normalizarTexto(
      `${item.titulo} ${item.codLivro} ${item.cdu} ${item.patrimonio} ${item.isbn} ${item.unidade}`
    );
    const bateBusca = !termo || textoBuscavel.includes(termo);

    return bateUnidade && bateBusca;
  });

  // 2. Agrupa os exemplares filtrados por título
  const livrosAgrupados = agruparPorTitulo(exemplaresFiltrados);

  // 3. Filtra pelo status geral do título (Disponível se >= 1 unidade livre; Emprestado se 0 livres)
  const resultadoFinal = livrosAgrupados.filter(livro => {
    return statusSelecionado === "todos" || livro.status === statusSelecionado;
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

    const textoDisp = `${livro.disponiveis} ${livro.disponiveis === 1 ? "disponível" : "disponíveis"}`;
    const textoEmp = `${livro.emprestados} ${livro.emprestados === 1 ? "emprestado" : "emprestados"}`;

    const itensDetalhes = [
      livro.cdus ? `<li><strong>CDU:</strong> ${escaparHTML(livro.cdus)}</li>` : "",
      livro.patrimonios ? `<li><strong>Patrimônio:</strong> ${escaparHTML(livro.patrimonios)}</li>` : "",
      livro.isbns ? `<li><strong>ISBN:</strong> ${escaparHTML(livro.isbns)}</li>` : "",
      livro.unidades ? `<li><strong>Unidade:</strong> ${escaparHTML(livro.unidades)}</li>` : ""
    ].filter(Boolean).join("");

    const mensagemWhats = encodeURIComponent(
      `Olá! Vi no catálogo online e gostaria de solicitar o empréstimo do livro "${livro.titulo}".`
    );

    const botaoAcao = disponivel
      ? `<a class="btn-acao btn-whatsapp" href="https://wa.me/${WHATSAPP_NUMERO}?text=${mensagemWhats}" target="_blank" rel="noopener">Solicitar via WhatsApp</a>`
      : `<span class="btn-acao btn-indisponivel">Todas as unidades emprestadas</span>`;

    return `
      <article class="card-livro">
        <div>
          <div class="card-topo">
            <span class="badge ${classeBadge}">${escaparHTML(livro.status)}</span>
            ${livro.codigos ? `<span class="codigo-tag">Cód: ${escaparHTML(livro.codigos)}</span>` : ""}
          </div>
          <h2 class="titulo-livro">${escaparHTML(livro.titulo)}</h2>
          <div class="contagem-exemplares">
            <span class="tag-contagem disp">${textoDisp}</span>
            <span class="tag-contagem emp">${textoEmp}</span>
            ${livro.total > 1 ? `<span class="tag-contagem">Total: ${livro.total}</span>` : ""}
          </div>
          ${itensDetalhes ? `<ul class="detalhes-livro">${itensDetalhes}</ul>` : ""}
        </div>
        ${botaoAcao}
      </article>
    `;
  }).join("");
}
