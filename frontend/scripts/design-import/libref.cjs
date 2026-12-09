const fs=require('fs');const T=process.argv[3]+'/node_modules/';
const p=require(T+'@babel/parser');const traverse=require(T+'@babel/traverse').default;
const src=fs.readFileSync(process.argv[2],'utf8');
const ast=p.parse(src,{sourceType:'module',plugins:['jsx'],errorRecovery:true});
const APP=[[15541,26965],[57348,59059],[62118,63353],[90812,96297]];
const isApp=l=>APP.some(([a,b])=>l>=a&&l<=b);
const refs={};
traverse(ast,{ Program(path){
  const binds=path.scope.bindings;
  for(const [name,b] of Object.entries(binds)){
    const line=b.path.node.loc.start.line;
    if(isApp(line)) continue;
    for(const r of b.referencePaths){ if(isApp(r.node.loc.start.line)){ refs[name]=refs[name]||{line,count:0,ex:''}; refs[name].count++; if(!refs[name].ex){const par=r.parentPath; refs[name].ex=src.slice(par.node.start,Math.min(par.node.end,par.node.start+80)).replace(/\s+/g,' ');} } }
  }
  path.stop();
}});
fs.writeFileSync(process.argv[4],JSON.stringify(refs,null,1));
console.log(Object.keys(refs).length);
