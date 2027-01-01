// The approved design's markup, kept as plain HTML files in app/markup so it can be compared line by line.
import fs from 'node:fs';
import path from 'node:path';
export const markup = (name) => fs.readFileSync(path.join(process.cwd(), 'app', 'markup', name + '.html'), 'utf8');
