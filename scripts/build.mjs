import {build} from 'esbuild';
await build({stdin:{contents:"export {default as readXlsxFile} from 'read-excel-file';",resolveDir:process.cwd(),loader:'js'},outfile:'public/vendor.js',bundle:true,minify:true,format:'esm'});
console.log('Browser dependencies built locally.');
