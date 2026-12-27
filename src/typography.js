'use strict';

// Keep standalone reports and the browser app independent of font servers.
const fs=require('node:fs');
const path=require('node:path');
const asset=name=>fs.readFileSync(path.join(__dirname,'../vendor',name));
const notice=family=>'/* '+asset(family+'-LICENSE.txt').toString().replace(/\r\n/g,'\n')+' */\n';
const source=family=>'url(data:font/woff2;base64,'+asset(family+'-latin.woff2').toString('base64')+') format("woff2")';

// The digit-only face also covers mixed labels, dates, controls and SVG axes.
module.exports=notice('inter')+notice('caladea')+
  '@font-face{font-family:Inter;font-weight:100 900;font-style:normal;font-display:swap;src:'+source('inter')+'}\n'+
  '@font-face{font-family:QueueDigits;font-weight:100 900;font-style:normal;font-display:swap;'+
    'src:local("Cambria"),local("Cambria Regular"),'+source('caladea')+';unicode-range:U+0030-0039}\n'+
  ':root{--ui:QueueDigits,"Segoe UI",Inter,"PingFang SC","Microsoft YaHei",system-ui,sans-serif;'+
  '--display:QueueDigits,Georgia,"Times New Roman",serif;--figures:Cambria,QueueDigits,"Times New Roman",serif;--figure-weight:400}'+
  'body,button,input,textarea,select,option,code,pre,svg text{font-family:var(--ui);font-optical-sizing:auto;font-variant-numeric:lining-nums tabular-nums}';
