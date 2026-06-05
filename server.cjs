const { createServer } = require('node:http');
const { createReadStream, existsSync } = require('node:fs');
const { mkdir, readFile, rename, stat, writeFile } = require('node:fs/promises');
const path = require('node:path');

const isPkg = typeof process.pkg !== 'undefined';
const serverDir = __dirname;
const writableDir = isPkg ? path.dirname(process.execPath) : serverDir;
const port = Number(process.env.PORT ?? 3000);
const bookmarkFile = path.resolve(process.env.BOOKSTORE_FILE ?? process.env.BOOKMARKS_FILE ?? path.join(writableDir, 'data', 'bookstore.json'));
const distDir = resolveStaticDir();

const jsonHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, PUT, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'content-type': 'application/json; charset=utf-8',
};

const uninitializedFile = {
  version: 1,
  encrypted: false,
  initialized: false,
};

createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);

    if (request.method === 'OPTIONS') {
      response.writeHead(204, jsonHeaders);
      response.end();
      return;
    }

    if (url.pathname === '/api/bookmarks') {
      await handleBookmarks(request, response);
      return;
    }

    await serveStaticFile(url.pathname, response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error';
    response.writeHead(500, jsonHeaders);
    response.end(JSON.stringify({ error: message }));
  }
}).listen(port, '0.0.0.0', () => {
  console.log(`Bookstore listening on http://localhost:${port}`);
  console.log(`Using bookmark file: ${bookmarkFile}`);
});

async function handleBookmarks(request, response) {
  if (request.method === 'GET') {
    response.writeHead(200, jsonHeaders);
    response.end(JSON.stringify(await readStoredFile(), null, 2));
    return;
  }

  if (request.method === 'PUT') {
    const file = validateStoredFile(JSON.parse(await readRequestBody(request)));
    await writeStoredFile(file);
    response.writeHead(200, jsonHeaders);
    response.end(JSON.stringify(file, null, 2));
    return;
  }

  response.writeHead(405, jsonHeaders);
  response.end(JSON.stringify({ error: 'Method not allowed' }));
}

async function readStoredFile() {
  try {
    const file = validateStoredFile(JSON.parse(await readFile(bookmarkFile, 'utf8')));

    if (isEncryptedFile(file)) {
      return file;
    }

    await writeStoredFile(uninitializedFile);
    return uninitializedFile;
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw error;
    }

    await writeStoredFile(uninitializedFile);
    return uninitializedFile;
  }
}

async function writeStoredFile(file) {
  await mkdir(path.dirname(bookmarkFile), { recursive: true });
  const tempFile = `${bookmarkFile}.tmp`;

  await writeFile(tempFile, `${JSON.stringify(file, null, 2)}\n`);
  await rename(tempFile, bookmarkFile);
}

function validateStoredFile(file) {
  if (!file || typeof file !== 'object' || Array.isArray(file)) {
    throw new Error('Bookmark file must be a JSON object.');
  }

  if (isEncryptedFile(file)) {
    return file;
  }

  return uninitializedFile;
}

function isEncryptedFile(file) {
  return (
    file?.version === 1 &&
    file?.encrypted === true &&
    file?.algorithm === 'AES-GCM' &&
    file?.kdf?.name === 'PBKDF2' &&
    file?.kdf?.hash === 'SHA-256' &&
    typeof file?.kdf?.iterations === 'number' &&
    typeof file?.kdf?.salt === 'string' &&
    typeof file?.iv === 'string' &&
    typeof file?.data === 'string'
  );
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';

    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      body += chunk;

      if (body.length > 5_000_000) {
        request.destroy(new Error('Request body is too large.'));
      }
    });
    request.on('end', () => resolve(body));
    request.on('error', reject);
  });
}

async function serveStaticFile(urlPath, response) {
  const requestedPath = urlPath === '/' ? '/index.html' : urlPath;
  const filePath = path.join(distDir, path.normalize(requestedPath));

  if (!filePath.startsWith(distDir)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const fileStats = await stat(filePath);

    if (!fileStats.isFile()) {
      throw new Error('Not a file');
    }

    response.writeHead(200, { 'content-type': contentTypeFor(filePath) });
    createReadStream(filePath).pipe(response);
  } catch {
    response.writeHead(404);
    response.end('Build the Angular app first, or run ng serve with proxy.conf.json during development.');
  }
}

function resolveStaticDir() {
  const packagedAssets = path.join(serverDir, 'server-public');
  const buildOutput = path.join(serverDir, 'dist', 'bookstore', 'browser');

  return existsSync(packagedAssets) ? packagedAssets : buildOutput;
}

function contentTypeFor(filePath) {
  const extension = path.extname(filePath);

  if (extension === '.html') return 'text/html; charset=utf-8';
  if (extension === '.js') return 'text/javascript; charset=utf-8';
  if (extension === '.css') return 'text/css; charset=utf-8';
  if (extension === '.json') return 'application/json; charset=utf-8';
  if (extension === '.ico') return 'image/x-icon';
  return 'application/octet-stream';
}
