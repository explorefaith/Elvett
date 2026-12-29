import http from 'node:http';

/**
 * Optional HTTP health endpoint used by container platforms such as Render.
 * The worker is a queue consumer, so this only reports liveness — it never
 * exposes job data, logs or credentials.
 */
export function startHealthServer({ port, workerId, isStopping }) {
  const server = http.createServer((request, response) => {
    const path = (request.url || '/').split('?')[0];
    if (request.method === 'GET' && (path === '/' || path === '/health' || path === '/healthz')) {
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.end(
        JSON.stringify({
          ok: true,
          service: 'meowpack-apk-worker',
          workerId,
          stopping: Boolean(isStopping()),
          time: new Date().toISOString(),
        }),
      );
      return;
    }
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  });
  server.listen(port, '0.0.0.0');
  server.on('error', (error) => {
    console.error(`Health server error on port ${port}:`, error.message);
  });
  return server;
}
