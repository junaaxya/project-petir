# PETIR 2 UI/UX Redesign — Local Development

Branch ini berasal dari source production PETIR 2.0 pada commit
`fce9d09b8a1a757c4c97add05e507de5a1c7b7b5`, termasuk default node
`petir2-nelayan-01`.

## Prasyarat

- Git
- Node.js 20 LTS
- npm
- Claude Code (opsional, untuk proses redesign)

Tidak diperlukan PostgreSQL, FastAPI lokal, token, API key, atau secret production.

## Clone dan jalankan

### SSH

```bash
git clone --branch redesign/petir2-ui-ux --single-branch git@github.com:junaaxya/project-petir.git
cd project-petir/web
npm ci
npm run dev
```

### HTTPS

```bash
git clone --branch redesign/petir2-ui-ux --single-branch https://github.com/junaaxya/project-petir.git
cd project-petir/web
npm ci
npm run dev
```

Buka `http://localhost:3000`.

Konfigurasi development yang aman sudah dilacak di `web/.env.development`:

```dotenv
NEXT_PUBLIC_API_BASE=
API_PROXY_TARGET=https://nelayan-sungailiat.petirlabs.com
PETIR_RAIN_SEMANTICS=rolling_1m_max
```

Browser hanya memanggil `/api/*` pada origin lokal. Next.js meneruskan request
tersebut ke API publik melalui server-side rewrite, sehingga tidak membutuhkan
CORS maupun credential.

## Verifikasi API lokal

Saat `npm run dev` aktif:

```bash
curl 'http://localhost:3000/api/health/latest?node=petir2-nelayan-01'
curl 'http://localhost:3000/api/lightning/latest?node=petir2-nelayan-01'
```

Semua halaman dashboard secara default menggunakan `petir2-nelayan-01`.

## Jalankan Claude Code

Dari root repository:

```bash
cd project-petir
claude
```

Scope redesign utama berada di `web/`. Shared TypeScript contracts berada di
`packages/contracts/ts/` dan ikut dibaca oleh build frontend.

Sebelum commit:

```bash
cd web
npm run lint
npm run build
```

## Batas keselamatan

- Gunakan endpoint query `GET` publik saja.
- Jangan menguji endpoint ingest, admin, siren command, atau endpoint write.
- Jangan menambahkan API key, token, password, cookie, atau salinan `.env`
  production ke repository.
- Simpan override pribadi hanya di `web/.env.local`; file tersebut diabaikan Git.
- Jangan mengubah default node dari `petir2-nelayan-01` menjadi global atau
  `rpi-lab-01`.
- Branch redesign tidak terhubung ke deployment production otomatis.
