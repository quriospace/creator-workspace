export function parseArguments(argv) {
  const values=[...argv],command=values.shift(),options={};
  let mode;
  if(command==="migrate"&&values[0]&&!values[0].startsWith("--"))mode=values.shift();
  for(let index=0;index<values.length;index+=1){
    const item=values[index];if(!item.startsWith("--"))throw new Error("Unexpected argument: "+item);
    const key=item.slice(2);if(key==="json"){options.json=true;continue;}
    if(!values[index+1]||values[index+1].startsWith("--"))throw new Error("Option --"+key+" requires a value.");
    options[key]=values[index+1];index+=1;
  }
  const allowed={
    build:["app","json","result-file"],test:["app","json","result-file"],
    "test:live":["app","profile","json","result-file"],
    deploy:["app","trusted-app","profile","artifact","json","result-file"],
    migrate:["app","profile","json","result-file"]
  }[command];
  if(!allowed)throw new Error("Unsupported operation: "+String(command));
  for(const key of Object.keys(options))if(!allowed.includes(key))throw new Error("Unsupported option for "+command+": --"+key);
  if(command==="migrate"&&!["plan","apply"].includes(mode))throw new Error("Migration command must be plan or apply.");
  return {command,mode,options};
}