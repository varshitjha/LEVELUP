import { Router, type Request, type Response } from 'express';
import { openApiDocument } from '../config/openapi.ts';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderDocsHtml(): string {
  const rows = Object.entries(openApiDocument.paths)
    .flatMap(([path, methods]) =>
      Object.entries(
        methods as Readonly<
          Record<
            string,
            {
              summary?: string;
              tags?: readonly string[];
              responses?: Readonly<Record<string, { description?: string }>>;
            }
          >
        >
      ).map(([method, spec]) => {
        const statuses = Object.entries(spec.responses ?? {})
          .map(([code, r]) => `<li><code>${escapeHtml(code)}</code> — ${escapeHtml(r.description ?? '')}</li>`)
          .join('');
        return `
            <article class="endpoint">
              <div class="endpoint-head">
                <span class="method method-${escapeHtml(method)}">${escapeHtml(method.toUpperCase())}</span>
                <code class="path">/api${escapeHtml(path)}</code>
                <span class="tag">${escapeHtml(spec.tags?.[0] ?? 'API')}</span>
              </div>
              <p class="summary">${escapeHtml(spec.summary ?? '')}</p>
              <ul class="responses">${statuses}</ul>
            </article>`;
      })
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LEVELUP API Reference</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0B0D11; color: #ECEFF4; line-height: 1.5; }
    main { max-width: 860px; margin: 0 auto; padding: 40px 24px 64px; }
    h1 { font-size: 26px; margin: 0 0 8px; }
    p.lead { color: #A0A8B8; margin: 0 0 24px; }
    a.spec-link { display: inline-block; margin-bottom: 28px; color: #60A5FA; text-decoration: none; border: 1px solid #232836; padding: 8px 14px; border-radius: 6px; font-size: 13px; }
    .endpoint { border: 1px solid #232836; background: #12151C; border-radius: 8px; padding: 18px 20px; margin-bottom: 14px; }
    .endpoint-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .method { font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 4px; letter-spacing: 0.04em; }
    .method-get { background: rgba(52,179,126,0.16); color: #34B37E; }
    .method-post { background: rgba(59,130,246,0.18); color: #60A5FA; }
    .path { font-size: 14px; color: #ECEFF4; font-weight: 600; }
    .tag { margin-left: auto; font-size: 12px; color: #70798C; }
    .summary { margin: 10px 0 8px; color: #CBD5E1; font-size: 14px; }
    .responses { margin: 0; padding-left: 18px; color: #A0A8B8; font-size: 13px; }
    .responses code { color: #ECEFF4; }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(openApiDocument.info.title)} <small style="color:#70798C;font-size:15px;">v${escapeHtml(openApiDocument.info.version)}</small></h1>
    <p class="lead">${escapeHtml(openApiDocument.info.description)}</p>
    <a class="spec-link" href="/api/openapi.json">OpenAPI 3.1 JSON Spec</a>
    ${rows}
  </main>
</body>
</html>`;
}

export function createDocsRouter(): Router {
  const router = Router();
  router.get('/openapi.json', (_req: Request, res: Response) => {
    res.json(openApiDocument);
  });
  router.get('/docs', (_req: Request, res: Response) => {
    res.type('html').send(renderDocsHtml());
  });
  return router;
}
