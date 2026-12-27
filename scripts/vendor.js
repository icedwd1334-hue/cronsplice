'use strict';
// npm install --no-save --package-lock=false esbuild@0.25.12 yaml@2.8.3
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const directory = path.dirname(require.resolve('yaml/package.json'));
if (esbuild.version!=='0.25.12' || require('yaml/package.json').version!=='2.8.3')
  throw Error('Check the versions at the top of scripts/vendor.js');
const license = fs.readFileSync(path.join(directory,'LICENSE'),'utf8').replace(/\r\n/g,'\n').trim();
const built = esbuild.buildSync({
  stdin:{contents:"export {parseDocument, parseAllDocuments, isMap, isSeq, isScalar, LineCounter} from './browser/index.js'",resolveDir:directory},
  bundle:true,write:false,minify:true,platform:'browser',format:'iife',globalName:'CronYAML',
  define:{'process.env.NODE_ENV':'"production"'}
});
fs.mkdirSync('vendor',{recursive:true});
fs.writeFileSync('vendor/yaml.js','/*! yaml 2.8.3 · ISC\n'+license+'\n*/\n'+built.outputFiles[0].text+
  "if (typeof module !== 'undefined') module.exports = CronYAML;\n");
