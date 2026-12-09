export type ModelPrice = { inputPrice:number; outputPrice:number };

// Compare a representative workload of one million input and one million output tokens.
export function priceScore(model:ModelPrice):number { return model.inputPrice + model.outputPrice; }
export function priceColor(model:ModelPrice):string {
 const fraction=Math.min(Math.log1p(Math.max(0,priceScore(model)))/Math.log1p(100),1);
 return `hsl(${Math.round(120*(1-fraction))} 70% 60%)`;
}
export function compareModelPrices(a:ModelPrice & {model:string},b:ModelPrice & {model:string}):number {
 return priceScore(a)-priceScore(b) || a.model.localeCompare(b.model);
}
