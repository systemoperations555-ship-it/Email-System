const fs=require('fs');const p=require(process.argv[3]+'/node_modules/@babel/parser');
const src=fs.readFileSync(process.argv[2],'utf8');
const ast=p.parse(src,{sourceType:'module',plugins:['jsx'],errorRecovery:true});
const out=[];
for(const s of ast.program.body){
  let names=[];
  if(s.type==='VariableDeclaration') names=s.declarations.map(d=>d.id.name||'{..}');
  else if(s.id) names=[s.id.name];
  const code=src.slice(s.start,s.end);
  const jsx=(code.match(/className=/g)||[]).length;
  out.push({l:s.loc.start.line,e:s.loc.end.line,t:s.type,n:names.join(','),len:code.length,jsx});
}
fs.writeFileSync(process.argv[4],JSON.stringify(out));
console.log(out.length);
