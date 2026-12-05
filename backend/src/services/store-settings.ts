import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';

export const STORE_SETTING_DEFAULTS={
 general:{storeName:'Fab Green Enterprises',description:'Thoughtfully prepared dehydrated vegetables, fruits, and wholesome ingredients.',contactEmail:'',contactPhone:'',businessAddress:'Sonipat, Haryana, India',gstin:'',websiteUrl:'',logoUrl:'',faviconUrl:'',copyrightText:'© Fab Green Enterprises',socialLinks:[] as Array<{label:string;url:string}>},
 regional:{currency:'INR',currencySymbol:'₹',locale:'en-IN',country:'India',state:'Haryana',timeZone:'Asia/Kolkata',dateFormat:'DD MMM YYYY',measurementUnits:'metric' as 'metric'|'imperial'},
 tax:{enabled:true,pricesIncludeTax:false,originCountry:'India',originState:'Haryana'},
 shipping:{defaultMethodId:'',handlingChargeCents:0,deliveryInformation:'Delivery availability and charges are confirmed at checkout.'},
 payments:{razorpayEnabled:true,codEnabled:true,codDisplayName:'Cash on delivery',onlineDisplayName:'Secure online payment',codInstructions:'Pay when your order arrives.'},
 orders:{orderPrefix:'FGE',minimumOrderCents:0,maximumOrderCents:0,customerRegistrationEnabled:true,guestCheckoutEnabled:false,allowCustomerCancellation:true,cancellationHours:24,inventoryReservationEnabled:true,lowStockThreshold:10,maintenanceMode:false,maintenanceMessage:'We are updating the store. Please check back soon.'},
 notifications:{customerOrderConfirmation:true,paymentConfirmation:true,orderStatusUpdates:true,orderCancellation:true,adminOrderNotifications:true,lowStockAlerts:true},
 storefront:{announcementEnabled:false,announcementText:'',promotionalMessage:'',footerDescription:'Natural foods, thoughtfully prepared in Sonipat, India.',footerContactInformation:'',footerLinks:[] as Array<{label:string;url:string}>,homepageBanners:[] as Array<{title:string;body:string;imageUrl:string;href:string}>},
 policies:{privacyPolicy:'',termsAndConditions:'',refundPolicy:'',shippingPolicy:'',cancellationPolicy:'',contactInformation:''},
} as const;
export type StoreSettingSection=keyof typeof STORE_SETTING_DEFAULTS;
const publicSections:StoreSettingSection[]=['general','regional','storefront','policies'];
export function settingKey(section:StoreSettingSection){return `store.${section}`}
export async function readStoreSetting<T extends StoreSettingSection>(section:T,tx:Prisma.TransactionClient|typeof prisma=prisma):Promise<(typeof STORE_SETTING_DEFAULTS)[T]>{
 const row=await tx.siteSetting.findUnique({where:{key:settingKey(section)},select:{value:true}});
 const saved=row?.value&&typeof row.value==='object'&&!Array.isArray(row.value)?row.value as Record<string,unknown>:{};
 return {...STORE_SETTING_DEFAULTS[section],...saved} as (typeof STORE_SETTING_DEFAULTS)[T];
}
export function isPublicSettingSection(section:StoreSettingSection){return publicSections.includes(section)}
