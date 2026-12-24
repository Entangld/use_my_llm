type Tier = {mode:'none'|'tier';threshold?:number;inputPrice?:number|null}|null;
export function contextFileEstimate(tokens:number|null,inputPrice:number,tier:Tier) {
 let rate:number|null=null,context='Unknown';
 if(tier?.mode==='none'){rate=inputPrice;context='Standard';}
 else if(tier?.mode==='tier' && tokens!==null && typeof tier.threshold==='number') {
  const long=tokens>tier.threshold;rate=long?tier.inputPrice??null:inputPrice;context=long?'Long':'Short';
 }
 return {estimatedCost:tokens!==null&&rate!==null?tokens*rate/1_000_000:null,context};
}
