import type { Request,Response } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { localProductMediaFilename,productMediaDirectory,publicProductMediaUrl } from '../config/media.js';
import { env } from '../config/env.js';
import { logAdminActivity } from '../services/admin-audit.js';
import { isPublicSettingSection,readStoreSetting,settingKey,STORE_SETTING_DEFAULTS,type StoreSettingSection } from '../services/store-settings.js';
import { HttpError } from '../utils/http.js';

const safeLink=z.string().trim().max(500).refine(value=>(value.startsWith('/')&&!value.startsWith('//'))||/^https?:\/\//i.test(value)||/^mailto:/i.test(value)||/^tel:/i.test(value),'Use a relative path or an http, https, mailto, or tel link.');
const socialLink=z.object({label:z.string().trim().min(1).max(40),url:z.string().url().max(500).refine(value=>/^https?:\/\//i.test(value))}).strict();
const footerLink=z.object({label:z.string().trim().min(1).max(60),url:safeLink}).strict();
const banner=z.object({title:z.string().trim().max(120),body:z.string().trim().max(500),imageUrl:z.string().url().max(1000).refine(value=>/^https?:\/\//i.test(value)),href:safeLink}).strict();
const schemas={
 general:z.object({storeName:z.string().trim().min(2).max(160),description:z.string().trim().max(1000),contactEmail:z.string().trim().email().max(254).or(z.literal('')),contactPhone:z.string().trim().max(30),businessAddress:z.string().trim().max(1000),gstin:z.string().trim().max(30),websiteUrl:z.string().trim().url().max(500).or(z.literal('')),logoUrl:z.string().trim().max(1000),faviconUrl:z.string().trim().max(1000),copyrightText:z.string().trim().max(240),socialLinks:z.array(socialLink).max(12)}).strict(),
 regional:z.object({currency:z.literal('INR'),currencySymbol:z.literal('₹'),locale:z.enum(['en-IN']),country:z.string().trim().min(2).max(100),state:z.string().trim().min(2).max(120),timeZone:z.enum(['Asia/Kolkata']),dateFormat:z.enum(['DD MMM YYYY','DD/MM/YYYY','YYYY-MM-DD']),measurementUnits:z.enum(['metric','imperial'])}).strict(),
 tax:z.object({enabled:z.boolean(),pricesIncludeTax:z.boolean(),originCountry:z.string().trim().min(2).max(100),originState:z.string().trim().min(2).max(120)}).strict(),
 shipping:z.object({defaultMethodId:z.string().trim().max(191),handlingChargeCents:z.number().int().min(0).max(2147483647),deliveryInformation:z.string().trim().max(1200)}).strict(),
 payments:z.object({razorpayEnabled:z.boolean(),codEnabled:z.boolean(),codDisplayName:z.string().trim().min(2).max(100),onlineDisplayName:z.string().trim().min(2).max(100),codInstructions:z.string().trim().max(500)}).strict(),
 orders:z.object({orderPrefix:z.string().trim().min(1).max(12).regex(/^[A-Za-z0-9-]+$/),minimumOrderCents:z.number().int().min(0).max(2147483647),maximumOrderCents:z.number().int().min(0).max(2147483647),customerRegistrationEnabled:z.boolean(),guestCheckoutEnabled:z.literal(false),allowCustomerCancellation:z.boolean(),cancellationHours:z.number().int().min(0).max(720),inventoryReservationEnabled:z.literal(true),lowStockThreshold:z.number().int().min(0).max(100000),maintenanceMode:z.boolean(),maintenanceMessage:z.string().trim().max(500)}).strict().superRefine((v,ctx)=>{if(v.maximumOrderCents&&v.maximumOrderCents<v.minimumOrderCents)ctx.addIssue({code:'custom',path:['maximumOrderCents'],message:'Maximum order value must be greater than or equal to the minimum.'})}),
 notifications:z.object({customerOrderConfirmation:z.boolean(),paymentConfirmation:z.boolean(),orderStatusUpdates:z.boolean(),orderCancellation:z.boolean(),adminOrderNotifications:z.boolean(),lowStockAlerts:z.boolean()}).strict(),
 storefront:z.object({announcementEnabled:z.boolean(),announcementText:z.string().trim().max(240),promotionalMessage:z.string().trim().max(500),footerDescription:z.string().trim().max(1000),footerContactInformation:z.string().trim().max(1000),footerLinks:z.array(footerLink).max(20),homepageBanners:z.array(banner).max(8)}).strict(),
 policies:z.object({privacyPolicy:z.string().max(30000),termsAndConditions:z.string().max(30000),refundPolicy:z.string().max(30000),shippingPolicy:z.string().max(30000),cancellationPolicy:z.string().max(30000),contactInformation:z.string().max(10000)}).strict(),
} satisfies Record<StoreSettingSection,z.ZodType>;
const sections=Object.keys(STORE_SETTING_DEFAULTS) as StoreSettingSection[];
export async function getAdminStoreConfiguration(_req:Request,res:Response){
 const [settings,shippingMethods,taxRates]=await Promise.all([Promise.all(sections.map(async section=>[section,await readStoreSetting(section)] as const)),prisma.shippingMethod.findMany({where:{isActive:true},select:{id:true,name:true,code:true,isDefault:true},orderBy:[{isDefault:'desc'},{name:'asc'}]}),prisma.taxRate.findMany({orderBy:[{country:'asc'},{state:'asc'}]})]);
 res.setHeader('Cache-Control','private, no-store');res.json({settings:Object.fromEntries(settings),shippingMethods,taxRates,gatewayStatus:{razorpayConfigured:Boolean(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET),razorpayEnvironment:env.RAZORPAY_ENVIRONMENT,currency:env.PAYMENT_CURRENCY,credentialsManagedBy:'Environment variables'}});
}
export async function updateStoreConfiguration(req:Request,res:Response){
 const section=z.enum(sections as [StoreSettingSection,...StoreSettingSection[]]).parse(req.params.section);const value=schemas[section].parse(req.body);
 const saved=await prisma.$transaction(async tx=>{const result=await tx.siteSetting.upsert({where:{key:settingKey(section)},create:{key:settingKey(section),value,isPublic:isPublicSettingSection(section)},update:{value,isPublic:isPublicSettingSection(section)}});await logAdminActivity(tx,{adminId:req.user!.id,action:'STORE_SETTINGS_UPDATED',targetType:'STORE_SETTING',targetId:section,description:`Updated ${section} store configuration.`});return result});
 res.json({section,settings:saved.value});
}
export async function getPublicStoreConfiguration(_req:Request,res:Response){
 const [generalSaved,regionalSaved,storefrontSaved,policiesSaved,shipping,orders]=await Promise.all([readStoreSetting('general'),readStoreSetting('regional'),readStoreSetting('storefront'),readStoreSetting('policies'),readStoreSetting('shipping'),readStoreSetting('orders')]);
 const publicShape=<T extends Record<string,unknown>>(value:T,defaults:T)=>Object.fromEntries(Object.keys(defaults).map(key=>[key,value[key]]));
 const general=publicShape(generalSaved as unknown as Record<string,unknown>,STORE_SETTING_DEFAULTS.general as unknown as Record<string,unknown>);const regional=publicShape(regionalSaved as unknown as Record<string,unknown>,STORE_SETTING_DEFAULTS.regional as unknown as Record<string,unknown>);const storefront=publicShape(storefrontSaved as unknown as Record<string,unknown>,STORE_SETTING_DEFAULTS.storefront as unknown as Record<string,unknown>);const policies=publicShape(policiesSaved as unknown as Record<string,unknown>,STORE_SETTING_DEFAULTS.policies as unknown as Record<string,unknown>);
 res.setHeader('Cache-Control','public, max-age=60, stale-while-revalidate=300');res.json({general,regional,storefront,policies,deliveryInformation:shipping.deliveryInformation,maintenance:{enabled:orders.maintenanceMode,message:orders.maintenanceMessage}});
}
function inspectImage(bytes:Buffer,key:string){if(bytes.length<16||bytes.length>2*1024*1024)throw new HttpError(400,'Choose an image smaller than 2 MB.');if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return {extension:'jpg',mime:'image/jpeg'};if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return {extension:'png',mime:'image/png'};if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return {extension:'webp',mime:'image/webp'};if(key==='faviconUrl'&&bytes.toString('ascii',0,4)==='\0\0\u0001\0')return {extension:'ico',mime:'image/x-icon'};throw new HttpError(400,'Use a valid JPEG, PNG, WebP, or ICO favicon image.');}
export async function uploadStoreBrandAsset(req:Request,res:Response){
 const key=z.enum(['logoUrl','faviconUrl']).parse(req.params.assetKey);if(!Buffer.isBuffer(req.body))throw new HttpError(400,'Upload the image as an octet-stream file.');const bytes=req.body as Buffer;const type=inspectImage(bytes,key);await mkdir(productMediaDirectory,{recursive:true});const filename=`${randomUUID()}.${type.extension}`;await writeFile(resolve(productMediaDirectory,filename),bytes,{flag:'wx',mode:0o644});const url=publicProductMediaUrl(filename);await prisma.adminActivityLog.create({data:{adminId:req.user!.id,action:'STORE_BRANDING_ASSET_UPLOADED',targetType:'STORE_SETTING',targetId:key,description:`Uploaded a pending store ${key==='logoUrl'?'logo':'favicon'} asset.`}});res.status(201).json({asset:{key,url,mime:type.mime}});
}
