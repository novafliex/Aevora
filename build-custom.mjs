import esbuild from "esbuild";
import sveltePlugin from "esbuild-svelte";
import {sveltePreprocess} from "svelte-preprocess";
for(const name of ["weg","media-popup","context-menu","fancy-toolbar"]){
 await esbuild.build({entryPoints:[`src/ui/svelte/${name}/index.ts`],bundle:true,format:"esm",minify:true,target:"esnext",platform:"browser",outfile:`dist-custom/${name}/index.js`,loader:{".yml":"text"},conditions:["svelte"],plugins:[sveltePlugin({cache:false,preprocess:sveltePreprocess({postcss:{plugins:[]}})})],logLevel:"warning"});
 console.log("Built "+name);
}
