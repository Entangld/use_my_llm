export function detailedMapProgress(phase:'index'|'review', completedPages:number, totalPages:number, reviewedDomains:number, totalDomains:number) {
 const fraction=(done:number,total:number)=>total>0?Math.max(0,Math.min(1,done/total)):0;
 return Math.round(phase==='index'?50*fraction(completedPages,totalPages):50+50*fraction(reviewedDomains,totalDomains));
}
