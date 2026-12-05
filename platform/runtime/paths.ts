export function normalizeApiPath(value:string):string {
  if(typeof value!=="string"||!value.startsWith("/")||value.includes("?")||value.includes("#")||value.includes("\\"))throw new Error("Invalid API route path.");
  const segments:string[]=[];
  for(const raw of value.split("/")){
    if(!raw)continue;
    let segment:string;
    try{segment=decodeURIComponent(raw);}catch{throw new Error("Invalid percent-encoding in API route path.");}
    if(!segment||segment==="."||segment===".."||segment.includes("/")||segment.includes("\\")||/[\u0000-\u001f\u007f]/.test(segment))throw new Error("Invalid API route segment.");
    segments.push(segment);
  }
  return segments.length?"/"+segments.join("/"):"";
}
