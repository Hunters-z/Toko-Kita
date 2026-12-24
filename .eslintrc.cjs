// Konfigurasi ESLint 8 (sesuai devDependency eslint ^8.57.1).
// Sebelumnya tidak ada berkas konfigurasi sehingga `npm run lint`
// selalu gagal "couldn't find a configuration file" (audit 24 Des 2026).
module.exports = {
  root: true,
  env: { browser: true, es2021: true, node: true },
  extends: ['react-app'],
  ignorePatterns: ['dist', 'node_modules', 'server/node_modules', 'public'],
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  rules: {
    // Kode lama memakai pola ini di beberapa tempat; jadikan peringatan
    // agar lint tetap berguna tanpa memblokir build.
    'no-unused-vars': 'warn',
  },
}
