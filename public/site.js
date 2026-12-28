const idioma = document.body.dataset.idioma;
const t = JSON.parse(document.body.dataset.textos);
const conversa = document.getElementById('conversa');
const form = document.getElementById('perguntar');
const campo = document.getElementById('pergunta');
const botao = form.querySelector('button');
const historico = [];

// Tudo entra como texto puro: nem a IA nem o visitante conseguem inserir HTML.
function criar(nome, classe, texto) {
  const e = document.createElement(nome);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

async function enviar(url, dados) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof corpo.detail === 'string' ? corpo.detail : 'falha');
  return corpo;
}

function mostrarProvas(troca, provas) {
  const caixa = criar('div', 'provas');
  caixa.append(criar('h3', '', t.fonte));
  const lista = criar('ul');
  for (const p of provas) {
    const item = criar('li');
    item.append(criar('strong', '', p.titulo), ` (${p.fonte}): “${p.trechos.join('”, “')}”`);
    if (/^https:\/\//.test(p.link)) {
      const a = criar('a', '', t.abrir);
      a.href = p.link;
      a.target = '_blank';
      a.rel = 'noopener';
      a.setAttribute('aria-label', `${t.abrir}: ${p.titulo}`);
      item.append(' ', a);
    }
    lista.append(item);
  }
  caixa.append(lista);
  troca.append(caixa);
}

function mostrarFaltas(troca, faltas) {
  const caixa = criar('div', 'falta');
  caixa.append(criar('h3', '', t.anotado));
  const lista = criar('ul');
  faltas.forEach((f) => lista.append(criar('li', '', f)));
  caixa.append(lista);
  troca.append(caixa);
}

async function perguntar(texto) {
  if (!texto || botao.disabled) return;
  botao.disabled = true;
  const troca = criar('div', 'troca');
  const q = criar('p', 'q', texto);
  q.setAttribute('aria-label', `${t.voce}: ${texto}`);
  const r = criar('p', 'r espera', t.pensando);
  troca.append(q, r);
  conversa.append(troca);
  conversa.scrollTop = troca.offsetTop - conversa.offsetTop;
  campo.value = '';
  try {
    const d = await enviar('/api/perguntar', { texto, idioma, historico: historico.slice(-6) });
    r.textContent = d.texto;
    if (d.provas.length) mostrarProvas(troca, d.provas);
    if (d.faltou.length) mostrarFaltas(troca, d.faltou);
    historico.push({ autor: 'visitante', texto }, { autor: 'assistente', texto: d.texto });
  } catch (erro) {
    r.textContent = t[erro.message] || t.falha;
    campo.value = texto;
  }
  r.classList.remove('espera');
  conversa.scrollTop = troca.offsetTop - conversa.offsetTop;
  botao.disabled = false;
}

form.addEventListener('submit', (e) => { e.preventDefault(); perguntar(campo.value.trim()); });
campo.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
});
form.querySelectorAll('.sugestoes button').forEach((b) => b.addEventListener('click', () => perguntar(b.textContent)));

const contato = document.getElementById('form-contato');
const aviso = document.getElementById('aviso-contato');
contato.addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = contato.querySelector('button');
  b.disabled = true;
  try {
    await enviar('/api/contato', Object.fromEntries(new FormData(contato)));
    contato.reset();
    aviso.textContent = t.enviada;
  } catch (erro) {
    aviso.textContent = erro.message === 'devagar' ? t.devagar : t.nao_enviada;
  }
  b.disabled = false;
});

// O atalho só aparece quando o chat saiu da tela.
const atalho = document.querySelector('.voltar');
new IntersectionObserver(([x]) => { atalho.hidden = x.isIntersecting; }).observe(document.getElementById('chat'));
atalho.addEventListener('click', () => campo.focus({ preventScroll: true }));
