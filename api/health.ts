import { sendJson, type ApiRequest, type ApiResponse } from './_lib/http.js';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  sendJson(res, 200, {
    status: 'ok',
    service: 'neko-ani',
    timestamp: new Date().toISOString(),
  });
}
