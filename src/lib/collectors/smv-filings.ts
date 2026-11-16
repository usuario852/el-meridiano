/**
 * Hechos de Importancia de la SMV para los 4 grandes bancos (MD #3 §4.2, pendiente #6 del CHANGELOG).
 *
 * Fuente: el actor de Apify `soyjb/bvl-peru-mcp`, que lee la API pública de la BVL
 * (documents.bvl.com.pe) y devuelve cada hecho con la URL del PDF original. Se llama como servidor
 * MCP por HTTP (Streamable HTTP + JSON-RPC) con `APIFY_TOKEN`. Sin token, el módulo se omite y la
 * tarjeta conserva el hecho de la edición previa.
 */
import type { PeruvianBankCard } from '@/types/meridiano';
import { fetchWithTimeout, type RunLog } from '@/lib/net';

const MCP_URL = process.env.APIFY_BVL_MCP_URL ?? 'https://soyjb--bvl-peru-mcp.apify.actor/mcp';

/** Código RPJ de cada emisor ante la SMV (de get_company_info). Interbank se reporta vía su holding IFS. */
export const SMV_RPJ: Record<PeruvianBankCard['bankCode'], string> = {
  BCP: 'B80005',
  BBVA: 'B80004',
  INTERBANK: 'OE2305',
  SCOTIABANK: 'B80012',
};

type Filing = NonNullable<PeruvianBankCard['latestSmvFiling']>;

interface CorporateActionsResult {
  events?: Array<{
    registerDate?: string;
    observation?: string | null;
    summary?: string;
    codes?: Array<{ friendlyDescription?: string }>;
    documents?: Array<{ url?: string }>;
  }>;
}

/** Lee una respuesta MCP que puede llegar como JSON o como flujo SSE (`data: {...}`). */
async function readRpc(res: Response): Promise<{ result?: { content?: Array<{ type: string; text?: string }>; isError?: boolean }; error?: { message: string } }> {
  const text = await res.text();
  if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
    const data = text
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .filter(Boolean)
      .pop();
    if (!data) throw new Error('MCP: flujo SSE sin datos');
    return JSON.parse(data);
  }
  return JSON.parse(text);
}

async function rpc(token: string, sessionId: string | null, body: object): Promise<Response> {
  const res = await fetchWithTimeout(
    MCP_URL,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
      },
      body: JSON.stringify(body),
    },
    45_000,
  );
  if (!res.ok && res.status !== 202) throw new Error(`MCP Apify HTTP ${res.status}`);
  return res;
}

function toFiling(result: CorporateActionsResult): Filing | undefined {
  const event = result.events?.[0];
  const url = event?.documents?.find((d) => d.url)?.url;
  if (!event || !url) return undefined;
  const date = (event.registerDate ?? '').slice(0, 10);
  const what = event.observation?.trim() || event.codes?.[0]?.friendlyDescription || event.summary?.replace(/^\S+\s+-\s+/, '') || 'Hecho de importancia';
  return { date, summary: what.replace(/\s+/g, ' ').replace(/\.$/, ''), documentUrl: url };
}

/** Último hecho de importancia (30 días) de cada banco. Los bancos sin hecho no aparecen en el mapa. */
export async function fetchSmvFilings(log: RunLog): Promise<Partial<Record<PeruvianBankCard['bankCode'], Filing>>> {
  const token = process.env.APIFY_TOKEN ?? process.env.APIFY_API_TOKEN;
  if (!token) {
    log.warn('SMV hechos de importancia', new Error('APIFY_TOKEN no configurado: se conserva el hecho de la edición previa'));
    return {};
  }

  const init = await rpc(token, null, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'el-meridiano-ingesta', version: '1.0' } },
  });
  const sessionId = init.headers.get('mcp-session-id');
  await readRpc(init);
  await rpc(token, sessionId, { jsonrpc: '2.0', method: 'notifications/initialized' }).catch(() => undefined);

  const out: Partial<Record<PeruvianBankCard['bankCode'], Filing>> = {};
  const codes = Object.entries(SMV_RPJ) as Array<[PeruvianBankCard['bankCode'], string]>;
  const results = await Promise.allSettled(
    codes.map(async ([bank, rpjCode], i) => {
      const res = await rpc(token, sessionId, {
        jsonrpc: '2.0',
        id: 10 + i,
        method: 'tools/call',
        params: { name: 'get_corporate_actions', arguments: { rpjCode, daysBack: 30, size: 5 } },
      });
      const msg = await readRpc(res);
      if (msg.error) throw new Error(msg.error.message);
      const text = msg.result?.content?.find((c) => c.type === 'text')?.text;
      if (!text || msg.result?.isError) throw new Error(text ?? 'respuesta vacía');
      const filing = toFiling(JSON.parse(text) as CorporateActionsResult);
      if (filing) out[bank] = filing;
    }),
  );
  results.forEach((r, i) => {
    if (r.status === 'rejected') log.warn(`SMV ${codes[i]![0]}`, r.reason);
  });
  return out;
}
