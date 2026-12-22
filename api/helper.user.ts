import { USERSCRIPT_SOURCE } from './_generated/userscript.js';

export default function handler(req: { method?: string }, res: {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.end('Method Not Allowed');
    return;
  }

  res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.statusCode = 200;
  res.end(req.method === 'HEAD' ? undefined : USERSCRIPT_SOURCE);
}
