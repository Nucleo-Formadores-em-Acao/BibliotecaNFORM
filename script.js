const API_URL = "https://script.google.com/a/macros/escola.pr.gov.br/s/AKfycbx-jTTd6g1WgXRyK-BiVqXCHOa2Plo0sEYsV9lgi3qucM5AIUIcYChhB2JInkTj14m7lQ/exec";
const WHATSAPP_NUMERO = "554133401607";
const STORAGE_KEY = "biblioteca_lista_leitura_v1";
const CAPAS_STORAGE_KEY = "biblioteca_capas_titulo_v1";

let todosExemplares = [];
let livrosCatalogo = [];
let listaLeitura = carregarListaStorage();

// Cache de capas: carrega URLs válidas salvas no navegador
const cacheCapas = carregarCapasStorage();
const filaCapas = [];
const buscasEmAndamento = new Set();
let workersAtivos = 0;
const MAX_WORKERS_CAPA = 2;

const listaEl = document.getElementById("lista-livros");
const buscaEl = document.getElementById("campo-busca");
const statusEl = document.getElementById("filtro-status");

const pillDisponiveisEl = document.getElementById("pill-disponiveis");
const pillEmprestadosEl = document.getElementById("pill-emprestados");

const btnAbrirLista = document.getElementById("btn-abrir-lista");
const btnFecharLista = document.getElementById("btn-fechar-lista");
const listaOverlay = document.getElementById("lista-overlay");
const listaDrawer = document.getElementById("lista-drawer");
const listaItensEl = document.getElementById("lista-itens");
const listaRodapeEl = document.getElementById("lista-rodape");
const contadorListaEl = document.getElementById("contador-lista");
const btnEnviarWhatsApp = document.getElementById("btn-enviar-whatsapp");
const btnLimparLista = document.getElementById("btn-limpar-lista");

document.addEventListener("DOMContentLoaded", () => {
  configurarBotaoArrastavel();
  carregarCatalogo();
});

buscaEl.addEventListener("input", aplicarFiltros);
statusEl.addEventListener("change", () => {
  sincronizarPillsResumo();
  aplicarFiltros();
});

// Clique nas pílulas do painel dinâmico alterna o filtro de status
[pillDisponiveisEl, pillEmprestadosEl].forEach((pill) => {
  pill.addEventListener("click", () => {
    const alvo = pill.getAttribute("data-status-filtro");
    statusEl.value = statusEl.value === alvo ? "todos" : alvo;
    sincronizarPillsResumo();
    aplicarFiltros();
  });
});

btnFecharLista.addEventListener("click", fecharLista);
listaOverlay.addEventListener("click", fecharLista);
btnEnviarWhatsApp.addEventListener("click", enviarPedidoWhatsApp);
btnLimparLista.addEventListener("click", limparLista);

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") fecharLista();
});

// Delegação de cliques nos cards de livros (adiciona ou remove sem abrir a gaveta)
listaEl.addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao) return;

  const chave = botao.getAttribute("data-chave");
  const acao = botao.getAttribute("data-acao");

  if (acao === "adicionar") {
    adicionarNaLista(chave);
  } else if (acao === "remover-card") {
    removerDaLista(chave);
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

// === CONTROLE DO BOTÃO FLUTUANTE ARRASTÁVEL (MOUSE E TOQUE) ===
function configurarBotaoArrastavel() {
  const MARGEM = 12;
  const LIMITE_ARRASTO = 6;

  let arrastando = false;
  let moveu = false;
  let ignorarProximoClique = false;
  let inicioX = 0;
  let inicioY = 0;
  let offsetX = 0;
  let offsetY = 0;
  let foiReposicionado = false;

  function limitarNaTela(x, y) {
    const largura = btnAbrirLista.offsetWidth;
    const altura = btnAbrirLista.offsetHeight;
    const maxX = Math.max(MARGEM, window.innerWidth - largura - MARGEM);
    const maxY = Math.max(MARGEM, window.innerHeight - altura - MARGEM);

    return {
      x: Math.min(Math.max(MARGEM, x), maxX),
      y: Math.min(Math.max(MARGEM, y), maxY)
    };
  }

  btnAbrirLista.addEventListener("pointerdown", (evento) => {
    if (evento.button !== 0 && evento.pointerType === "mouse") return;

    const rect = btnAbrirLista.getBoundingClientRect();
    arrastando = true;
    moveu = false;
    inicioX = evento.clientX;
    inicioY = evento.clientY;
    offsetX = evento.clientX - rect.left;
    offsetY = evento.clientY - rect.top;

    btnAbrirLista.setPointerCapture(evento.pointerId);
  });

  btnAbrirLista.addEventListener("pointermove", (evento) => {
    if (!arrastando) return;

    const dx = evento.clientX - inicioX;
    const dy = evento.clientY - inicioY;

    if (!moveu && Math.hypot(dx, dy) > LIMITE_ARRASTO) {
      moveu = true;
      foiReposicionado = true;
      btnAbrirLista.classList.add("arrastando");
    }

    if (!moveu) return;

    const pos = limitarNaTela(evento.clientX - offsetX, evento.clientY - offsetY);
    btnAbrirLista.style.left = `${pos.x}px`;
    btnAbrirLista.style.top = `${pos.y}px`;
    btnAbrirLista.style.right = "auto";
    btnAbrirLista.style.bottom = "auto";
  });

  function finalizarArrasto(evento) {
    if (!arrastando) return;
    arrastando = false;

    if (btnAbrirLista.hasPointerCapture(evento.pointerId)) {
      btnAbrirLista.releasePointerCapture(evento.pointerId);
    }

    btnAbrirLista.classList.remove("arrastando");

    if (moveu) {
      ignorarProximoClique = true;
      setTimeout(() => {
        ignorarProximoClique = false;
      }, 60);
    }
  }

  btnAbrirLista.addEventListener("pointerup", finalizarArrasto);
  btnAbrirLista.addEventListener("pointercancel", finalizarArrasto);

  btnAbrirLista.addEventListener("click", () => {
    if (ignorarProximoClique) {
      ignorarProximoClique = false;
      return;
    }
    abrirLista();
  });

  // Mantém o botão visível se a janela for redimensionada após o usuário movê-lo
  window.addEventListener("resize", () => {
    if (!foiReposicionado) return;
    const rect = btnAbrirLista.getBoundingClientRect();
    const pos = limitarNaTela(rect.left, rect.top);
    btnAbrirLista.style.left = `${pos.x}px`;
    btnAbrirLista.style.top = `${pos.y}px`;
  });
}

function destacarBotaoLista() {
  btnAbrirLista.classList.remove("pulso");
  void btnAbrirLista.offsetWidth;
  btnAbrirLista.classList.add("pulso");
}

function carregarCapasStorage() {
  try {
    const salvo = localStorage.getItem(CAPAS_STORAGE_KEY);
    const objeto = salvo ? JSON.parse(salvo) : {};
    return new Map(Object.entries(objeto));
  } catch {
    return new Map();
  }
}

function salvarCapaStorage(chave, url) {
  cacheCapas.set(chave, url);
  if (!url || url === "SEM_CAPA") return;

  try {
    const paraSalvar = {};
    cacheCapas.forEach((valor, k) => {
      if (valor && valor !== "SEM_CAPA") {
        paraSalvar[k] = valor;
      }
    });
    localStorage.setItem(CAPAS_STORAGE_KEY, JSON.stringify(paraSalvar));
  } catch {
    // Ignora se o armazenamento local estiver cheio
  }
}

function enfileirarBuscaCapa(livro) {
  if (cacheCapas.has(livro.chave) || buscasEmAndamento.has(livro.chave)) return;
  if (filaCapas.some(item => item.chave === livro.chave)) return;

  filaCapas.push(livro);
  processarFilaCapas();
}

function processarFilaCapas() {
  while (workersAtivos < MAX_WORKERS_CAPA && filaCapas.length > 0) {
    const livro = filaCapas.shift();
    if (cacheCapas.has(livro.chave) || buscasEmAndamento.has(livro.chave)) continue;

    workersAtivos += 1;
    buscasEmAndamento.add(livro.chave);

    descobrirCapaLivro(livro)
      .then((urlEncontrada) => {
        if (urlEncontrada) {
          salvarCapaStorage(livro.chave, urlEncontrada);
          aplicarCapaNoCard(livro.chave, livro.titulo, urlEncontrada);
        } else {
          cacheCapas.set(livro.chave, "SEM_CAPA");
        }
      })
      .finally(() => {
        buscasEmAndamento.delete(livro.chave);
        workersAtivos -= 1;
        setTimeout(processarFilaCapas, 300);
      });
  }
}

async function descobrirCapaLivro(livro) {
  const tituloLimpo = limparTituloParaBusca(livro.titulo);
  if (tituloLimpo.length < 2) return null;

  const urlPt = await buscarGoogleBooks(`intitle:${encodeURIComponent(tituloLimpo)}`, tituloLimpo, true);
  if (urlPt) return urlPt;

  const urlGeral = await buscarGoogleBooks(`intitle:${encodeURIComponent(tituloLimpo)}`, tituloLimpo, false);
  if (urlGeral) return urlGeral;

  return null;
}

async function buscarGoogleBooks(query, tituloParaValidar, apenasPortugues = false) {
  try {
    const filtroIdioma = apenasPortugues ? "&langRestrict=pt" : "";
    const resposta = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${query}${filtroIdioma}&maxResults=5`);
    if (!resposta.ok) return null;

    const dados = await resposta.json();
    if (!Array.isArray(dados.items)) return null;

    for (const item of dados.items) {
      const info = item.volumeInfo;
      const links = info?.imageLinks;
      const urlBruta = links?.thumbnail || links?.smallThumbnail;
      if (!urlBruta) continue;

      if (tituloParaValidar && !tituloCompativel(tituloParaValidar, info.title || "")) {
        continue;
      }

      return urlBruta
        .replace(/^http:\/\//i, "https://")
        .replace("&edge=curl", "");
    }
    return null;
  } catch {
    return null;
  }
}

function limparTituloParaBusca(titulo) {
  return String(titulo || "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(vol\.?|volume|ed\.?|edição)\s*\d+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tituloCompativel(tituloOriginal, tituloRetornado) {
  const normOrig = normalizarTexto(tituloOriginal).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const normRet = normalizarTexto(tituloRetornado).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

  if (!normOrig || !normRet) return false;
  if (normOrig === normRet) return true;

  const stopWords = new Set(["o", "a", "os", "as", "de", "do", "da", "dos", "das", "e", "em", "um", "uma", "para", "com", "por"]);

  const extrairPalavras = (txt, minLen) => txt
    .split(/\s+/)
    .filter(p => p.length >= minLen && !stopWords.has(p));

  let palavrasOrig = extrairPalavras(normOrig, 3);
  let palavrasRet = new Set(extrairPalavras(normRet, 3));

  if (palavrasOrig.length === 0) {
    palavrasOrig = extrairPalavras(normOrig, 2);
    palavrasRet = new Set(extrairPalavras(normRet, 2));
  }

  if (palavrasOrig.length === 0 || palavrasRet.size === 0) return false;

  const coincidencias = palavrasOrig.filter(p => palavrasRet.has(p)).length;
  return (coincidencias / palavrasOrig.length) >= 0.6;
}

function aplicarCapaNoCard(chave, titulo, url) {
  const containers = document.querySelectorAll(".capa-container");
  containers.forEach((container) => {
    if (container.dataset.chave !== chave) return;

    const placeholder = container.querySelector(".capa-placeholder");
    if (placeholder) placeholder.classList.add("oculto");

    let img = container.querySelector("img.capa-img");
    if (!img) {
      img = document.createElement("img");
      img.className = "capa-img";
      img.alt = `Capa de ${titulo}`;
      img.loading = "lazy";
      img.onerror = () => {
        img.style.display = "none";
        if (placeholder) placeholder.classList.remove("oculto");
      };
      container.prepend(img);
    }
    img.src = url;
  });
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
    sincronizarPillsResumo();
    aplicarFiltros();
  } catch (erro) {
    console.error("Erro ao carregar acervo:", erro);
    document.getElementById("resumo-percentual").textContent = "Indisponível";
    listaEl.innerHTML = `
      <div class="mensagem-estado">
        <strong>Não foi possível carregar o acervo no momento.</strong><br>
        Verifique se a implantação do Apps Script está liberada para "Qualquer pessoa".
      </div>
    `;
  }
}

function animarNumero(elemento, valorFinal, duracao = 650) {
  const inicio = performance.now();

  function passo(agora) {
    const progresso = Math.min((agora - inicio) / duracao, 1);
    const suavizado = 1 - Math.pow(1 - progresso, 3);
    elemento.textContent = Math.round(valorFinal * suavizado);
    if (progresso < 1) {
      requestAnimationFrame(passo);
    }
  }

  requestAnimationFrame(passo);
}

function atualizarContadores(exemplares) {
  const disponiveis = exemplares.filter(l => l.status === "Disponível").length;
  const emprestados = exemplares.filter(l => l.status === "Emprestado").length;
  const total = disponiveis + emprestados;

  const pctDisp = total > 0 ? Math.round((disponiveis / total) * 100) : 0;
  const pctEmp = total > 0 ? 100 - pctDisp : 0;

  animarNumero(document.getElementById("total-disponiveis"), disponiveis);
  animarNumero(document.getElementById("total-emprestados"), emprestados);

  document.getElementById("pct-disponiveis").textContent = `(${pctDisp}%)`;
  document.getElementById("pct-emprestados").textContent = `(${pctEmp}%)`;
  document.getElementById("resumo-percentual").textContent = `${pctDisp}% livre para empréstimo`;

  const barraProgresso = document.getElementById("barra-progresso");
  barraProgresso.setAttribute("aria-valuenow", String(pctDisp));

  requestAnimationFrame(() => {
    document.getElementById("barra-disponiveis").style.width = `${pctDisp}%`;
    document.getElementById("barra-emprestados").style.width = `${pctEmp}%`;
  });
}

function sincronizarPillsResumo() {
  const atual = statusEl.value;

  const dispAtivo = atual === "Disponível";
  const empAtivo = atual === "Emprestado";

  pillDisponiveisEl.classList.toggle("ativo", dispAtivo);
  pillDisponiveisEl.setAttribute("aria-pressed", String(dispAtivo));

  pillEmprestadosEl.classList.toggle("ativo", empAtivo);
  pillEmprestadosEl.setAttribute("aria-pressed", String(empAtivo));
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
        isbns: new Set()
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
    if (item.isbn) grupo.isbns.add(item.isbn);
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
    isbns: Array.from(grupo.isbns).join(", ")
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
  destacarBotaoLista();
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

function gerarHashTitulo(texto) {
  let hash = 0;
  const str = String(texto || "");
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function obterArteSvgCapa(indice) {
  const padroes = [
    `<svg class="capa-svg-arte" viewBox="0 0 160 240" aria-hidden="true">
      <path d="M24 240 V110 A56 56 0 0 1 136 110 V240" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.28"/>
      <path d="M40 240 V116 A40 40 0 0 1 120 116 V240" fill="none" stroke="currentColor" stroke-width="1" opacity="0.18"/>
      <circle cx="80" cy="48" r="14" fill="currentColor" opacity="0.14"/>
    </svg>`,
    `<svg class="capa-svg-arte" viewBox="0 0 160 240" aria-hidden="true">
      <circle cx="132" cy="42" r="54" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.22"/>
      <circle cx="132" cy="42" r="34" fill="currentColor" opacity="0.09"/>
      <circle cx="28" cy="204" r="46" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.2"/>
    </svg>`,
    `<svg class="capa-svg-arte" viewBox="0 0 160 240" aria-hidden="true">
      <rect x="14" y="14" width="132" height="212" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.32"/>
      <rect x="20" y="20" width="120" height="200" rx="2" fill="none" stroke="currentColor" stroke-width="0.7" opacity="0.2"/>
      <polygon points="80,28 84,33 80,38 76,33" fill="currentColor" opacity="0.45"/>
      <polygon points="80,202 84,207 80,212 76,207" fill="currentColor" opacity="0.45"/>
    </svg>`,
    `<svg class="capa-svg-arte" viewBox="0 0 160 240" aria-hidden="true">
      <path d="M-10 190 Q45 145 95 185 T175 165" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.26"/>
      <path d="M-10 212 Q55 168 105 205 T175 188" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.18"/>
      <path d="M-10 42 Q50 75 110 38 T175 56" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.2"/>
    </svg>`
  ];
  return padroes[indice % padroes.length];
}

function gerarHtmlCapa(livro) {
  const urlCache = cacheCapas.get(livro.chave);
  const temUrlValida = urlCache && urlCache !== "SEM_CAPA";

  if (!cacheCapas.has(livro.chave)) {
    enfileirarBuscaCapa(livro);
  }

  const hash = gerarHashTitulo(livro.chave || livro.titulo);
  const temaIdx = hash % 6;
  const padraoIdx = Math.floor(hash / 6) % 4;
  const arteSvg = obterArteSvgCapa(padraoIdx);

  const imgHtml = temUrlValida
    ? `<img class="capa-img" src="${escaparHTML(urlCache)}" alt="Capa de ${escaparHTML(livro.titulo)}" loading="lazy" onerror="this.style.display='none'; this.nextElementSibling.classList.remove('oculto');">`
    : "";

  const classePlaceholder = temUrlValida
    ? `capa-placeholder capa-tema-${temaIdx} oculto`
    : `capa-placeholder capa-tema-${temaIdx}`;

  return `
    <div class="capa-container" data-chave="${escaparHTML(livro.chave)}">
      ${imgHtml}
      <div class="${classePlaceholder}">
        ${arteSvg}
        <span class="capa-selo">Biblioteca</span>
        <span class="capa-placeholder-titulo">${escaparHTML(livro.titulo)}</span>
        <span class="capa-ornamento" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H10a2 2 0 0 1 2 2v14a1.5 1.5 0 0 0-1.5-1.5H4.5A2.5 2.5 0 0 0 2 20V5.5z"/>
            <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H14a2 2 0 0 0-2 2v14a1.5 1.5 0 0 1 1.5-1.5h6A2.5 2.5 0 0 1 22 20V5.5z"/>
          </svg>
        </span>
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
      botaoAcao = `<button type="button" class="btn-acao btn-na-lista" data-acao="remover-card" data-chave="${escaparHTML(livro.chave)}">✓ Na lista (remover)</button>`;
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
