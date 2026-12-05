import { Prisma, ShippingCalculationType } from '@prisma/client';
import { HttpError } from '../utils/http.js';

type Tx=Prisma.TransactionClient;
export type ShippingAddress={country:string;state:string;city:string;postalCode:string};
export type ShippingOption={id:string;code:string;label:string;description:string;shippingCents:number;minimumDeliveryDays:number;maximumDeliveryDays:number;estimatedDelivery:string;codEnabled:boolean;rateId:string|null};
export function calculateShippingCharge(input:{calculationType:ShippingCalculationType;baseChargeCents:number;rateChargeCents?:number|null;freeShippingOverCents?:number|null;subtotalCents:number}){
 const charge=input.rateChargeCents??input.baseChargeCents;
 if(input.calculationType===ShippingCalculationType.FREE_SHIPPING)return 0;
 if(input.freeShippingOverCents!=null&&input.subtotalCents>=input.freeShippingOverCents)return 0;
 return charge;
}
const norm=(value:string|null|undefined)=>(value||'').trim().toLocaleLowerCase('en');
const inRange=(value:number|null,min:number|null,max:number|null)=>min===null||value!==null&&value>=min?max===null||value!==null&&value<=max:false;

export async function calculateShippingOptions(tx:Tx,input:{address:ShippingAddress;subtotalCents:number;weightGrams:number|null}){
 const country=input.address.country.trim();
 const [methods,locations,zones]=await Promise.all([
  tx.shippingMethod.findMany({where:{isActive:true},include:{rates:{where:{isActive:true}}},orderBy:[{isDefault:'desc'},{name:'asc'}]}),
  tx.serviceableLocation.findMany({where:{country:{equals:country}}}),
  tx.shippingZone.findMany({where:{isActive:true,country:{equals:country}},orderBy:[{postalPrefix:'desc'},{state:'desc'}]}),
 ]);
 const state=norm(input.address.state),city=norm(input.address.city),postal=input.address.postalCode.trim();
 const eligible:ShippingOption[]=[];
 for(const method of methods){
  const locationCandidates=locations.filter(location=>(location.shippingMethodId===null||location.shippingMethodId===method.id)&&(!location.state||norm(location.state)===state)&&(!location.city||norm(location.city)===city)&&(!location.postalCode||norm(location.postalCode)===norm(postal)));
  const locationScore=(row:typeof locationCandidates[number])=>Number(Boolean(row.shippingMethodId))*1000+Number(Boolean(row.postalCode))*100+Number(Boolean(row.city))*10+Number(Boolean(row.state));
  locationCandidates.sort((a,b)=>locationScore(b)-locationScore(a)||b.updatedAt.getTime()-a.updatedAt.getTime());
  const location=locationCandidates[0];
 const legacyZone=zones.filter(zone=>(!zone.state||norm(zone.state)===state)&&(!zone.postalPrefix||postal.startsWith(zone.postalPrefix))).sort((a,b)=>(b.postalPrefix?.length||0)-(a.postalPrefix?.length||0)||Number(Boolean(b.state))-Number(Boolean(a.state)))[0];
  if(location&&!location.isServiceable)continue;
  const rates=method.rates.filter(rate=>(!rate.country||norm(rate.country)===norm(country))&&(!rate.state||norm(rate.state)===state)&&(!rate.city||norm(rate.city)===city)&&(!rate.postalPrefix||postal.startsWith(rate.postalPrefix))&&inRange(input.subtotalCents,rate.minimumOrderCents,rate.maximumOrderCents)&&inRange(input.weightGrams,rate.minimumWeightGrams,rate.maximumWeightGrams));
  const rateScore=(row:typeof rates[number])=>Number(Boolean(row.postalPrefix))*1000+Number(Boolean(row.city))*100+Number(Boolean(row.state))*10+Number(Boolean(row.country));
  rates.sort((a,b)=>rateScore(b)-rateScore(a)||b.updatedAt.getTime()-a.updatedAt.getTime());
  const rate=rates[0];
  if(method.rates.length&&!rate)continue;
  const explicitRateLocation=Boolean(rate&&(rate.country||rate.state||rate.city||rate.postalPrefix));
  if(!location&&!legacyZone&&!explicitRateLocation)continue;
  if(!location&&method.code==='STANDARD'&&!legacyZone&&!explicitRateLocation)continue;
  if(method.calculationType===ShippingCalculationType.WEIGHT_BASED&&input.weightGrams===null)continue;
  const baseChargeCents=location?.shippingCents??(method.code==='STANDARD'&&legacyZone?legacyZone.shippingCents:method.baseChargeCents);
  const freeOver=rate?.freeShippingOverCents??(method.code==='STANDARD'?legacyZone?.freeShippingOverCents:null);
  const shippingCents=calculateShippingCharge({calculationType:method.calculationType,baseChargeCents,rateChargeCents:rate?.shippingCents,freeShippingOverCents:freeOver,subtotalCents:input.subtotalCents});
  const minimumDeliveryDays=location?.minimumDeliveryDays??method.minimumDeliveryDays;
  const maximumDeliveryDays=location?.maximumDeliveryDays??method.maximumDeliveryDays;
  const codEnabled=method.code==='STANDARD'&&legacyZone?legacyZone.codEnabled:method.codEnabled;
  eligible.push({id:method.id,code:method.code,label:method.name,description:method.description||`${method.calculationType.replaceAll('_',' ').toLowerCase()} delivery`,shippingCents,minimumDeliveryDays,maximumDeliveryDays,estimatedDelivery:`${minimumDeliveryDays}–${maximumDeliveryDays} business days`,codEnabled,rateId:rate?.id||null});
 }
 return {eligible};
}

export async function getShippingOption(tx:Tx,input:{address:ShippingAddress;subtotalCents:number;weightGrams:number|null;shippingMethod?:string;defaultShippingMethod?:string}){
 const {eligible}=await calculateShippingOptions(tx,input);
 if(!eligible.length)throw new HttpError(422,'Delivery is not available for this postal code. Please check the address or contact Fab Green Enterprises.');
 const selected=input.shippingMethod?eligible.find(option=>option.id===input.shippingMethod||option.code===input.shippingMethod):eligible.find(option=>option.id===input.defaultShippingMethod||option.code===input.defaultShippingMethod)||eligible[0];
 if(!selected)throw new HttpError(422,'That shipping method is not available for this delivery address. Refresh shipping options and choose another method.');
 return {options:eligible,selected};
}

