export type CartCalculationInput={quantity:number;priceCents:number|null;originalPriceCents:number|null;availableQuantity:number;published:boolean;active:boolean};
export type CartCalculation={itemCount:number;subtotalCents:number;discountCents:number;shippingCents:null;taxCents:null;estimatedTotalCents:number|null;pricingComplete:boolean;available:boolean;checkoutReady:boolean;currency:'INR'};

function cents(value:bigint){if(value>BigInt(Number.MAX_SAFE_INTEGER))throw new RangeError('Cart total exceeds the supported monetary range.');return Number(value)}

export function calculateCart(items:CartCalculationInput[]):CartCalculation{
  let quantity=0;let subtotal=0n;let discount=0n;let pricingComplete=true;let available=true;
  for(const item of items){
    quantity+=item.quantity;
    if(item.priceCents===null){pricingComplete=false;available=false;continue}
    subtotal+=BigInt(item.priceCents)*BigInt(item.quantity);
    if(item.originalPriceCents!==null&&item.originalPriceCents>item.priceCents)discount+=BigInt(item.originalPriceCents-item.priceCents)*BigInt(item.quantity);
    if(!item.published||!item.active||item.availableQuantity<item.quantity)available=false;
  }
  const subtotalCents=cents(subtotal);const discountCents=cents(discount);
  return {itemCount:quantity,subtotalCents,discountCents,shippingCents:null,taxCents:null,estimatedTotalCents:pricingComplete?subtotalCents:null,pricingComplete,available,checkoutReady:items.length>0&&pricingComplete&&available,currency:'INR'};
}
