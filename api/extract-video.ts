import { AppError } from '../src/shared/errors.js';
import { extractVideoUrl, validateExtractRequest } from './_lib/extract.js';
import {
  applyCors,
  handlePreflight,
  rateLimit,
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

const ERROR_STATUS: Record<string, number> = {
  validation: 400,
  not_found: 404,
  timeout: 504,
  userscript_required: 400,
};

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const corsAllowed = applyCors(req, res);
  if (handlePreflight(req, res, corsAllowed)) return;
  if (!corsAllowed) {
    sendJson(res, 403, { error: 'Origin not allowed' });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const limit = rateLimit(req, { bucket: 'extract-video', limit: 30, windowMs: 60_000 });
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    sendJson(res, 429, { error: '请求过于频繁，请稍后再试' });
    return;
  }

  try {
    const body = await readJsonBody(req, 64 * 1024);
    const request = validateExtractRequest(body);
    const result = await extractVideoUrl(request);

    if (!result.videoUrl) {
      sendJson(res, 404, {
        error: '未找到视频地址，请尝试其他剧集或片源',
        debug: result.debug,
      });
      return;
    }

    sendJson(res, 200, { videoUrl: result.videoUrl, debug: result.debug });
  } catch (error) {
    if (error instanceof AppError) {
      const status = ERROR_STATUS[error.code] ?? 500;
      if (status >= 500) console.error('[extract-video]', error.code, error.message);
      sendJson(res, status, { error: error.message });
      return;
    }
    console.error(
      '[extract-video] unexpected error:',
      error instanceof Error ? error.message : error,
    );
    sendJson(res, 500, { error: '视频解析服务暂时不可用' });
  }
}
