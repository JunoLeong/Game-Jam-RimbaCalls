// Zips dist/ into game.zip with index.html at the root and forward-slash paths,
// which is what GamePix expects. (Don't use PowerShell's Compress-Archive: it can write
// backslash paths that break the upload.)
import { createWriteStream, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import yazl from 'yazl';
import yauzl from 'yauzl';

const DIST = 'dist';
const OUT = 'game.zip';

if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`No ${DIST}/index.html. Run "npm run build" first.`);
  process.exit(1);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = walk(DIST);
const zip = new yazl.ZipFile();
for (const file of files) {
  const name = relative(DIST, file).split(sep).join('/');
  zip.addFile(file, name);
}
zip.end();

await new Promise((resolve, reject) => {
  zip.outputStream.pipe(createWriteStream(OUT)).on('close', resolve).on('error', reject);
});

// Verify: index.html at the root and no backslashes.
const entries = await new Promise((resolve, reject) => {
  yauzl.open(OUT, { lazyEntries: true }, (err, zf) => {
    if (err) return reject(err);
    const names = [];
    zf.on('entry', (e) => {
      names.push(e.fileName);
      zf.readEntry();
    });
    zf.on('end', () => resolve(names));
    zf.on('error', reject);
    zf.readEntry();
  });
});

const problems = [];
if (!entries.includes('index.html')) problems.push('index.html is not at the zip root');
if (entries.some((n) => n.includes('\\'))) problems.push('some paths contain backslashes');
if (problems.length) {
  console.error(`${OUT} is broken: ${problems.join('; ')}`);
  process.exit(1);
}

const sizeMb = (statSync(OUT).size / 1024 / 1024).toFixed(2);
console.log(`Wrote ${OUT} (${entries.length} files, ${sizeMb} MB), index.html at the root.`);
