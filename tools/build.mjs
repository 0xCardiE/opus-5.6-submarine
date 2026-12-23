// npm run build -> dist/ : static files, ready for any web host
import { build } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(import.meta.url), '../..'), out = path.join(root, 'dist'), at = (...p) => path.join(root, ...p);
fs.mkdirSync(out, { recursive: true });
const common = { bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none', alias: { three: at('vendor/three.module.js'), 'three/utils': at('vendor/BufferGeometryUtils.js') } };
await build({ ...common, entryPoints: [at('src/main.js')], outfile: path.join(out, 'game.js') });
await build({ ...common, entryPoints: [at('src/audio/bake-worker.js')], outfile: path.join(out, 'bake-worker.js') });
await build({ entryPoints: [at('css/style.css')], minify: true, outfile: path.join(out, 'style.css') });
const html = fs.readFileSync(at('index.html'), 'utf8').replace('css/style.css', 'style.css').replace(/<script type="importmap">.*?<\/script>\n/s, '').replace('./src/main.js', './game.js');
fs.writeFileSync(path.join(out, 'index.html'), html); fs.copyFileSync(at('vendor/THREE-LICENSE'), path.join(out, 'THREE-LICENSE.txt')); fs.copyFileSync(at('CREDITS.md'), path.join(out, 'CREDITS.md'));
fs.cpSync(at('assets'), path.join(out, 'assets'), { recursive: true });
for (const f of fs.readdirSync(out)) console.log(f.padEnd(22), (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + ' KB');
