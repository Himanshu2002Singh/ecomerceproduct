export interface TaxBreakdownSnapshot {enabled:boolean;rateBasisPoints:number;pricesIncludeTax:boolean;taxableCents:number;cgstCents:number;sgstCents:number;igstCents:number;component:'NONE'|'CGST_SGST'|'IGST'}
export function calculateTaxBreakdown(input:{taxableCents:number;rateBasisPoints:number;enabled:boolean;pricesIncludeTax:boolean;interstate:boolean}):{taxCents:number;snapshot:TaxBreakdownSnapshot}{
 const rate=input.enabled?input.rateBasisPoints:0;const taxable=BigInt(Math.max(0,Math.trunc(input.taxableCents)));const basisPoints=BigInt(Math.max(0,Math.trunc(rate)));
 const taxCents=input.pricesIncludeTax?Number((taxable*basisPoints+BigInt(10000+rate)/2n)/BigInt(10000+rate)):Number((taxable*basisPoints+5000n)/10000n);
 const half=Math.floor(taxCents/2);return {taxCents,snapshot:{enabled:input.enabled,rateBasisPoints:rate,pricesIncludeTax:input.pricesIncludeTax,taxableCents:Number(taxable),cgstCents:input.enabled&&!input.interstate?half:0,sgstCents:input.enabled&&!input.interstate?taxCents-half:0,igstCents:input.enabled&&input.interstate?taxCents:0,component:input.enabled?(input.interstate?'IGST':'CGST_SGST'):'NONE'}};
}
