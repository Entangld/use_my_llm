import { priceColor, priceScore, type ModelPrice } from '../../lib/model-pricing';

export default function PriceBadge({model}:{model:ModelPrice}) {
 const description=`Combined price: $${priceScore(model)} per million input and one million output tokens`;
 return <span className="model-price-badge" style={{backgroundColor:priceColor(model)}} aria-label={description} title={description}>$</span>;
}
