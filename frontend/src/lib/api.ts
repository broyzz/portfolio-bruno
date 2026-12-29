/** Chama o servidor em JSON. Se der errado, lança o motivo que ele informou. */
export async function chamar<T>(url: string, metodo = "GET", corpo?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: metodo,
    headers: { "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  })
  const dados = await r.json().catch(() => ({}))
  if (!r.ok) throw new ErroDaApi(typeof dados.detail === "string" ? dados.detail : "falha", r.status)
  return dados as T
}

export class ErroDaApi extends Error {
  constructor(
    mensagem: string,
    readonly status: number
  ) {
    super(mensagem)
  }
}
