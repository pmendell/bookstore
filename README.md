# Bookstore

A small Angular app for maintaining a shared JSON-backed list of URLs with searchable keywords.

## Data File

Bookstore data is stored outside browser local storage in `data/bookstore.json` by default. To place the file somewhere else, including a mounted network path, start the app with `BOOKSTORE_FILE`:

```bash
BOOKSTORE_FILE=/path/to/bookstore.json npm start
```

Before the first unlock, the JSON file is an uninitialized marker:

```json
{
  "version": 1,
  "encrypted": false,
  "initialized": false
}
```

After unlock, bookmark data is encrypted at rest using a password-derived AES-GCM key. If the password is forgotten, the data cannot be recovered.

## Development

Run the API and Angular development server together:

```bash
npm start
```

Open `http://localhost:4200/`. The Angular dev server proxies `/api/bookmarks` to the file-backed API on port `3000`.

To run the two pieces separately, use `npm run api` and `npm run start:client` in separate terminals.

## Production-Style Local Run

Build the Angular app, then let the Node API serve both the static app and the bookmark API:

```bash
npm run build:client
npm run build:copy
npm run api
```

Open `http://localhost:3000/`.

## Portable Binaries

Build platform binaries:

```bash
npm run build
```

The outputs are:

- `dist/bookstore-linux`
- `dist/bookstore-win.exe`
- `dist/bookstore-mac-arm`
- `dist/bookstore-mac-x64`

Run the matching binary, then open `http://localhost:3000/` in the browser you want to use.

The default encrypted data file is `data/bookstore.json` beside the executable. You can replace it with an encrypted Bookstore file from another computer; it will unlock as long as the user knows the password. You can also point to a file elsewhere with `BOOKSTORE_FILE=/path/to/bookstore.json ./bookstore-linux`.

Packaging uses `@yao-pkg/pkg` with Node 22 targets. If your active `node` is older, the build script will use a Node 22 install from `~/.nvm/versions/node/` when available, or you can set `URL_BOOKMARKS_PKG_NODE=/path/to/node22`.

## Behavior

- Edit URLs and comma-separated keywords inline.
- Filter the visible list with a case-insensitive regular expression matched against keywords.
- Use `Go` to make a best-effort attempt to reuse one browser content tab. Browser security rules can still force a new tab in some cases.
- Use `+` to insert a row beneath the current row and `-` to remove the current row.
- Unlock with a password before viewing or editing bookmarks. After a successful unlock, choose `Enter` to use the app or `Change Password` to re-encrypt the file with a new password.
- Changing the password requires entering the new password twice. If the password is forgotten, encrypted bookmark data cannot be recovered.
- The unlocked session auto-locks after 30 minutes of inactivity.
- If the JSON file is missing, empty, or uninitialized, the first unlock creates an encrypted file containing a single `https://www.google.com` seed entry.

## Building

```bash
npm run build
```

To build a single target:

```bash
npm run dist:linux
npm run dist:win
npm run dist:mac-arm
npm run dist:mac-x64
```
## Tests

```bash
npm test
```
# bookstore
