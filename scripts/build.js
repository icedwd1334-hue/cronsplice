'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.resolve(__dirname,'..',name),'utf8').replace(/\r\n/g,'\n');
const examples = Object.fromEntries(['nightly','plain','weekly','locked'].map(k=>[k,read('examples/'+k+'.cron')]));
const sources = {
  TYPE:require('../src/typography'),
  CSS:['web/style.css','web/theme.css','web/interaction.css','web/optimize.css','web/detail.css'].map(read).join('\n'),
  ENGINE:['vendor/yaml.js','src/engine.js','src/workflows.js','src/kube.js','src/history.js','src/preview.js','src/optimizer.js','src/reports.js'].map(read).join('\n'),
  SAMPLES:'const samples = '+JSON.stringify(examples).replace(/</g,'\\u003c')+';\nconst snapshots = '+
    read('examples/github/snapshots.json').replace(/</g,'\\u003c')+';\nconst manifest='+JSON.stringify(read('examples/kubernetes/mixed.yaml')).replace(/</g,'\\u003c')+
    ';\nconst traces=['+['opentelemetry-collector-contrib','shared-workflows','semantic-conventions','cli-jobs'].map(n=>read('examples/history/'+n+'.json').replace(/</g,'\\u003c')).join(',')+'];',
  APP:['web/inspector.js','web/app.js','web/interaction.js','web/audit.js','web/traces.js','web/optimize.js'].map(read).join('\n')
};
const html = read('web/template.html').replace(/\/\*(TYPE|CSS|ENGINE|SAMPLES|APP)\*\//g, (_,k)=>sources[k]);
if (process.argv.includes('--check')) {
  if (read('index.html') !== html) throw Error('Stale index.html. Run npm run build');
} else {
  fs.writeFileSync(path.resolve(__dirname,'../index.html'),html);
}
