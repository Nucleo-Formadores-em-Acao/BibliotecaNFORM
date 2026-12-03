const API_URL = "https://script.google.com/a/macros/escola.pr.gov.br/s/AKfycbx-jTTd6g1WgXRyK-BiVqXCHOa2Plo0sEYsV9lgi3qucM5AIUIcYChhB2JInkTj14m7lQ/exec";
const WHATSAPP_NUMERO = "554133401607";
const STORAGE_KEY = "biblioteca_lista_leitura_v1";

let todosExemplares = [];
let livrosCatalogo = [];
let listaLeitura = carregarListaStorage();

// Cache em memória das URLs de capa por ISBN (evita requisições repetidas ao filtrar)
const cacheCapas = new Map();

const listaEl = document.getElementById("lista-livros");
const buscaEl = document.getElementById("campo-busca");
const statusEl = document.getElementById("filtro-status");

const btnAbrirLista = document.getElementById("btn-abrir-lista");
const btnFecharLista = document.getElementById("btn-fechar-lista");
const listaOverlay = document.getElementById("lista-overlay");
const listaDrawer = document.getElementById("lista-drawer");
const listaItensEl = document.getElementById("lista-itens");
const listaRodapeEl = document.getElementById("lista-rodape");
const contadorListaEl = document.getElementById("contador-lista");
const btnEnviarWhatsApp = document.getElementById("btn-enviar-whatsapp");
const btnLimparLista = document.getElementById("btn-limpar-lista");

document.addEventListener("DOMContentLoaded", carregarCatalogo);
buscaEl.addEventListener("input", aplicarFiltros);
statusEl.addEventListener("change", aplicarFiltros);

btnAbrirLista.addEventListener("click", abrirLista);
btnFecharLista.addEventListener("click", fecharLista);
listaOverlay.addEventListener("click", fecharLista);
btnEnviarWhatsApp.addEventListener("click", enviarPedidoWhatsApp);
btnLimparLista.addEventListener("click", limparLista);

// Salva no cache quando a capa carrega com sucesso
listaEl.addEventListener("load", (evento) => {
  const img = evento.target;
  if (img.tagName !== "IMG" || !img.dataset.isbn) return;
  cacheCapas.set(img.dataset.isbn, img.src);
}, true);

// Fallback automático: Open Library -> Google Books -> Capa padrão
listaEl.addEventListener("error", async (evento) => {
  const img = evento.target;
  if (img.tagName !== "IMG" || !img.dataset.isbn) return;

  const isbn = img.dataset.isbn;
  const tentativa = img.dataset.tentativa || "openlibrary";

  if (tentativa === "openlibrary") {
    img.dataset.tentativa = "googlebooks";
    const urlGoogle = await buscarCapaGoogleBooks(isbn);

    if (urlGoogle) {
      cacheCapas.set(isbn, urlGoogle);
      img.src = urlGoogle;
      return;
    }
  }

  // Se nenhuma base tiver a capa, ativa a capa ilustrada padrão
  cacheCapas.set(isbn, "SEM_CAPA");
  exibirPlaceholderCapa(img);
}, true);

// Delegação de cliques nos cards de livros
listaEl.addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao) return;

  const chave = botao.getAttribute("data-chave");
  const acao = botao.getAttribute("data-acao");

  if (acao === "adicionar") {
    adicionarNaLista(chave);
  } else if (acao === "abrir-lista") {
    abrirLista();
  }
});

// Delegação de cliques dentro da gaveta da lista de leitura
listaItensEl.addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao) return;

  const chave = botao.getAttribute("data-chave");
  const acao = botao.getAttribute("data-acao");

  if (acao === "remover") {
    removerDaLista(chave);
  }
});

async function buscarCapaGoogleBooks(isbn) {
  try {
    const resposta = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}`);
    if (!resposta.ok) return null;

    const dados = await resposta.json();
    const links = dados.items?.[0]?.volumeInfo?.imageLinks;
    const urlBruta = links?.thumbnail || links?.smallThumbnail;

    return urlBruta ? urlBruta.replace(/^http:\/\//i, "https://") : null;
  } catch {
    return null;
  }
}

function exibirPlaceholderCapa(img) {
  const container = img.closest(".capa-container");
  if (!container) return;

  img.style.display = "none";
  const placeholder = container.querySelector(".capa-placeholder");
  if (placeholder) {
    placeholder.classList.remove("oculto");
  }
}

function extrairIsbnValido(isbnBruto) {
  if (!isbnBruto) return "";
  const partes = String(isbnBruto).split(/[,;/\s]+/);

  for (const parte of partes) {
    const limpo = parte.replace(/[^0-9Xx]/g, "").toUpperCase();
    if (limpo.length === 10 || limpo.length === 13) {
      return limpo;
    }
  }
  return "";
}

function carregarListaStorage() {
  try {
    const salvo = localStorage.getItem(STORAGE_KEY);
    return salvo ? JSON.parse(salvo) : [];
  } catch {
    return [];
  }
}

function salvarListaStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(listaLeitura));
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
    sincronizarListaComEstoque();
    atualizarContadores(todosExemplares);
    atualizarInterfaceLista();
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
        codigosDisponiveis: [],
        isbns: new Set(),
        isbnPrincipal: ""
      });
    }

    const grupo = mapa.get(chave);

    if (item.status === "Disponível") {
      grupo.disponiveis += 1;
      if (item.codLivro) grupo.codigosDisponiveis.push(item.codLivro);
    } else {
      grupo.emprestados += 1;
    }

    if (item.codLivro) grupo.codigos.add(item.codLivro);
    if (item.isbn) {
      grupo.isbns.add(item.isbn);
      if (!grupo.isbnPrincipal) {
        grupo.isbnPrincipal = extrairIsbnValido(item.isbn);
      }
    }
  });

  return Array.from(mapa.values()).map(grupo => ({
    chave: grupo.chave,
    titulo: grupo.titulo,
    disponiveis: grupo.disponiveis,
    emprestados: grupo.emprestados,
    status: grupo.disponiveis > 0 ? "Disponível" : "Emprestado",
    codigos: Array.from(grupo.codigos).join(", "),
    codigosDisponiveis: grupo.codigosDisponiveis,
    codigoSelecionado: grupo.codigosDisponiveis[0] || "",
    isbns: Array.from(grupo.isbns).join(", "),
    isbnPrincipal: grupo.isbnPrincipal
  }));
}

function sincronizarListaComEstoque() {
  const mapaEstoque = new Map(livrosCatalogo.map(l => [l.chave, l]));
  const chavesVistas = new Set();

  listaLeitura = listaLeitura
    .map(item => {
      if (chavesVistas.has(item.chave)) return null;
      const livroAtual = mapaEstoque.get(item.chave);
      if (!livroAtual || livroAtual.disponiveis <= 0) return null;

      chavesVistas.add(item.chave);
      const codigoValido = livroAtual.codigosDisponiveis.includes(item.codigoUnidade)
        ? item.codigoUnidade
        : livroAtual.codigoSelecionado;

      return {
        chave: livroAtual.chave,
        titulo: livroAtual.titulo,
        codigoUnidade: codigoValido
      };
    })
    .filter(Boolean);

  salvarListaStorage();
}

function adicionarNaLista(chave) {
  const livro = livrosCatalogo.find(l => l.chave === chave);
  if (!livro || livro.disponiveis <= 0) return;

  const jaExiste = listaLeitura.some(item => item.chave === chave);
  if (jaExiste) return;

  listaLeitura.push({
    chave: livro.chave,
    titulo: livro.titulo,
    codigoUnidade: livro.codigoSelecionado
  });

  salvarListaStorage();
  atualizarInterfaceLista();
  aplicarFiltros();
}

function removerDaLista(chave) {
  listaLeitura = listaLeitura.filter(item => item.chave !== chave);
  salvarListaStorage();
  atualizarInterfaceLista();
  aplicarFiltros();
}

function limparLista() {
  listaLeitura = [];
  salvarListaStorage();
  atualizarInterfaceLista();
  aplicarFiltros();
}

function abrirLista() {
  listaOverlay.classList.add("ativo");
  listaDrawer.classList.add("ativo");
  listaDrawer.setAttribute("aria-hidden", "false");
}

function fecharLista() {
  listaOverlay.classList.remove("ativo");
  listaDrawer.classList.remove("ativo");
  listaDrawer.setAttribute("aria-hidden", "true");
}

function atualizarInterfaceLista() {
  contadorListaEl.textContent = listaLeitura.length;

  if (listaLeitura.length === 0) {
    listaItensEl.innerHTML = `<p class="lista-vazia">Sua lista de leitura está vazia. Adicione livros disponíveis do catálogo.</p>`;
    listaRodapeEl.classList.add("oculto");
    return;
  }

  listaRodapeEl.classList.remove("oculto");

  listaItensEl.innerHTML = listaLeitura.map(item => `
    <div class="lista-item">
      <div class="lista-item-topo">
        <span class="lista-item-titulo">${escaparHTML(item.titulo)}</span>
        <button type="button" class="btn-remover-item" data-acao="remover" data-chave="${escaparHTML(item.chave)}">Remover</button>
      </div>
      ${item.codigoUnidade ? `<div class="lista-item-sub">Cód. unidade: ${escaparHTML(item.codigoUnidade)}</div>` : ""}
    </div>
  `).join("");
}

function enviarPedidoWhatsApp() {
  if (listaLeitura.length === 0) return;

  const nome = document.getElementById("leitor-nome").value.trim();

  const listaFormatada = listaLeitura.map((item, idx) => {
    const codTexto = item.codigoUnidade ? ` (Cód: ${item.codigoUnidade})` : "";
    return `${idx + 1}. *${item.titulo}*${codTexto}`;
  }).join("\n");

  let mensagem = `Olá! Vi no catálogo online e gostaria de solicitar o empréstimo da minha lista de leitura:\n\n${listaFormatada}`;

  if (nome) {
    mensagem += `\n\n*Nome:* ${nome}`;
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

function gerarHtmlCapa(livro) {
  const isbn = livro.isbnPrincipal;
  const statusCache = isbn ? cacheCapas.get(isbn) : "SEM_CAPA";
  const mostrarSomentePlaceholder = !isbn || statusCache === "SEM_CAPA";

  const urlInicial = !mostrarSomentePlaceholder
    ? (statusCache || `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-M.jpg?default=false`)
    : "";

  const imgHtml = !mostrarSomentePlaceholder
    ? `<img class="capa-img" src="${escaparHTML(urlInicial)}" data-isbn="${escaparHTML(isbn)}" data-tentativa="openlibrary" alt="Capa de ${escaparHTML(livro.titulo)}" loading="lazy">`
    : "";

  const classePlaceholder = mostrarSomentePlaceholder ? "capa-placeholder" : "capa-placeholder oculto";

  return `
    <div class="capa-container">
      ${imgHtml}
      <div class="${classePlaceholder}">
        <span class="capa-placeholder-icone">📘</span>
        <span class="capa-placeholder-titulo">${escaparHTML(livro.titulo)}</span>
      </div>
    </div>
  `;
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

    const estaNaLista = listaLeitura.some(item => item.chave === livro.chave);

    const textoDisp = `${livro.disponiveis} ${livro.disponiveis === 1 ? "disponível" : "disponíveis"}`;
    const textoEmp = `${livro.emprestados} ${livro.emprestados === 1 ? "emprestado" : "emprestados"}`;

    const detalheISBN = livro.isbns
      ? `<ul class="detalhes-livro"><li><strong>ISBN:</strong> ${escaparHTML(livro.isbns)}</li></ul>`
      : "";

    let botaoAcao = "";
    if (!disponivel) {
      botaoAcao = `<span class="btn-acao btn-indisponivel">Todas as unidades emprestadas</span>`;
    } else if (estaNaLista) {
      botaoAcao = `<button type="button" class="btn-acao btn-na-lista" data-acao="abrir-lista" data-chave="${escaparHTML(livro.chave)}">✓ Na sua lista de leitura</button>`;
    } else {
      botaoAcao = `<button type="button" class="btn-acao btn-adicionar" data-acao="adicionar" data-chave="${escaparHTML(livro.chave)}">+ Adicionar à lista</button>`;
    }

    return `
      <article class="card-livro ${classeCard}">
        <div>
          <div class="card-topo">
            <span class="badge ${classeBadge}">${escaparHTML(livro.status)}</span>
            ${livro.codigos ? `<span class="codigo-tag">Cód: ${escaparHTML(livro.codigos)}</span>` : ""}
          </div>
          ${gerarHtmlCapa(livro)}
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
