// SENJA DUEL — local development server, Node 22.
import { createServer } from 'node:http';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import {
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = realpathSync(join(here, 'game'));
const port = Number(process.argv[2] ?? 8080);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

function insideRoot(file: string): boolean {
  const pathFromRoot = relative(root, file);

  return (
    pathFromRoot === '' ||
    (
      pathFromRoot !== '..' &&
      !pathFromRoot.startsWith(`..${sep}`) &&
      !isAbsolute(pathFromRoot)
    )
  );
}

const server = createServer((req, res) => {
  const reply = (status: number, message: string) => {
    res.writeHead(status, {
      'content-type': 'text/plain; charset=utf-8',
      'x-content-type-options': 'nosniff',
    });

    res.end(req.method === 'HEAD' ? undefined : `${message}\n`);
  };

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    reply(405, 'method not allowed');
    return;
  }

  let pathname: string;

  try {
    pathname = decodeURIComponent(
      new URL(req.url ?? '/', 'http://localhost').pathname,
    );

    if (pathname.includes('\0')) {
      reply(400, 'bad request');
      return;
    }
  } catch {
    reply(400, 'bad request');
    return;
  }

  const candidate = resolve(
    root,
    pathname === '/' ? 'index.html' : `.${pathname}`,
  );

  if (!insideRoot(candidate)) {
    reply(404, 'not found');
    return;
  }

  try {
    // Resolve symlinks before the final containment check.
    const file = realpathSync(candidate);

    if (!insideRoot(file) || !statSync(file).isFile()) {
      reply(404, 'not found');
      return;
    }

    const data = readFileSync(file);

    res.writeHead(200, {
      'content-type':
        TYPES[extname(file)] ?? 'application/octet-stream',
      'content-length': data.length,
      'x-content-type-options': 'nosniff',
    });

    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    reply(404, 'not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(
    `SENJA DUEL serving game/ at http://localhost:${port}`,
  );
});
