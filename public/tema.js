// Aplica o tema antes de a página aparecer: a escolha salva ou, na falta dela, a do sistema.
(() => {
  let tema = null;
  try {
    tema = localStorage.getItem('theme');
  } catch {
    // Navegação privada pode bloquear o armazenamento.
  }
  const escuro = tema ? tema === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('dark', escuro);
})();
