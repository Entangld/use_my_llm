// A pair of dollar-denominated amounts can otherwise be mistaken for inline math.
export function protectCurrencyMath() {
 return (tree: {children?: any[]}, file: {value: unknown}) => {
  const source=String(file.value);
  function visit(node:{children?: any[]}) {
   if(!Array.isArray(node.children))return;
   node.children.forEach((child,index)=>{
    if(child.type==='inlineMath') {
     const start=child.position?.start?.offset,end=child.position?.end?.offset;
     if(typeof start==='number'&&typeof end==='number') {
      const original=source.slice(start,end);
      if(/^\$\d/.test(original)&&/\d/.test(source[end]??'')) {
       node.children![index]={type:'text',value:original,position:child.position};
       return;
      }
     }
    }
    visit(child);
   });
  }
  visit(tree);
 };
}
