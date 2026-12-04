import { createHash, randomBytes } from 'node:crypto';
import { CartStatus, Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { HttpError } from '../utils/http.js';
import { calculateCart } from '../services/cart-calculation.js';
import { z } from 'zod';

const GUEST_COOKIE='fge_guest_cart';
const CART_TTL_MS=30*24*60*60*1000;
const cookieOptions={httpOnly:true,secure:env.NODE_ENV==='production',sameSite:'lax' as const,path:'/',maxAge:CART_TTL_MS};
const guestHash=(token:string)=>createHash('sha256').update(token).digest('hex');

async function currentCart(req:Request,res:Response){
  if(req.user){return prisma.cart.upsert({where:{userId:req.user.id},create:{userId:req.user.id,status:CartStatus.ACTIVE},update:{status:CartStatus.ACTIVE}})}
  let token=req.cookies?.[GUEST_COOKIE] as string|undefined;
  if(token&&!/^[A-Za-z0-9_-]{40,60}$/.test(token))token=undefined;
  if(token){
    const hash=guestHash(token);const old=await prisma.cart.findUnique({where:{guestSessionHash:hash}});
    if(old?.status===CartStatus.ACTIVE&&old.expiresAt&&old.expiresAt>new Date()){
      const cart=await prisma.cart.update({where:{id:old.id},data:{expiresAt:new Date(Date.now()+CART_TTL_MS)}});res.cookie(GUEST_COOKIE,token,cookieOptions);return cart;
    }
    if(old?.status===CartStatus.ACTIVE)await prisma.cart.update({where:{id:old.id},data:{status:CartStatus.EXPIRED}});
  }
  token=randomBytes(32).toString('base64url');const expiresAt=new Date(Date.now()+CART_TTL_MS);
  const cart=await prisma.cart.create({data:{guestSessionHash:guestHash(token),status:CartStatus.ACTIVE,expiresAt}});
  res.cookie(GUEST_COOKIE,token,cookieOptions);return cart;
}

const cartInclude={items:{orderBy:{updatedAt:'desc' as const},include:{variant:{include:{product:{include:{category:{select:{id:true,name:true,slug:true,isActive:true}},images:{orderBy:[{isPrimary:'desc' as const},{sortOrder:'asc' as const}]}}},inventory:true}}}}};
async function cartView(cartId:string){
  const cart=await prisma.cart.findUnique({where:{id:cartId},include:cartInclude});
  const items=(cart?.items||[]).map(item=>{
    const v=item.variant,p=v.product,available=Math.max(0,(v.inventory?.quantity||0)-(v.inventory?.reservedQuantity||0));
    const published=p.status==='PUBLISHED'&&p.category.isActive;const active=v.isActive;
    const price=v.priceCents;const original=v.originalPriceCents;
    const availability=!published?'Product is no longer available.':!active?'This pack is unavailable.':price===null?'Price is not confirmed.':available===0?'Out of stock.':item.quantity>available?`Only ${available} left.`:null;
    return {variantId:v.id,productId:p.id,productSlug:p.slug,productName:p.name,sku:v.sku,packLabel:v.packLabel,netWeight:v.netWeight,quantity:item.quantity,priceCents:price,originalPriceCents:original,itemSubtotalCents:price===null?null:price*item.quantity,itemDiscountCents:price!==null&&original!==null?Math.max(original-price,0)*item.quantity:0,availableQuantity:available,imageUrl:p.images[0]?.imageUrl||null,imageAlt:p.images[0]?.altText||p.name,published,active,availability};
  });
  const summary=calculateCart(items.map(item=>({quantity:item.quantity,priceCents:item.priceCents,originalPriceCents:item.originalPriceCents,availableQuantity:item.availableQuantity,published:item.published,active:item.active})));
  return {cartId:cart?.id||cartId,items,summary};
}

async function lockCart(tx:Prisma.TransactionClient,cartId:string){await tx.$queryRaw(Prisma.sql`SELECT id FROM Cart WHERE id = ${cartId} FOR UPDATE`)}
async function validateVariant(tx:Prisma.TransactionClient,variantId:string,quantity:number){
  await tx.$queryRaw(Prisma.sql`SELECT variantId FROM Inventory WHERE variantId = ${variantId} FOR UPDATE`);
  const variant=await tx.productVariant.findUnique({where:{id:variantId},include:{inventory:true,product:{include:{category:true}}}});
  if(!variant||!variant.isActive||variant.priceCents===null||variant.product.status!=='PUBLISHED'||!variant.product.category.isActive)throw new HttpError(409,'That product or pack is not currently available.');
  const available=Math.max(0,(variant.inventory?.quantity||0)-(variant.inventory?.reservedQuantity||0));
  if(available<quantity)throw new HttpError(409,available?`Only ${available} units are currently available.`:'That product is out of stock.');
  return variant;
}

function noStore(res:Response){res.setHeader('Cache-Control','private, no-store')}
export async function getCart(req:Request,res:Response){noStore(res);const cart=await currentCart(req,res);res.json(await cartView(cart.id))}
export async function getCartSummary(req:Request,res:Response){noStore(res);const cart=await currentCart(req,res);const view=await cartView(cart.id);res.json({cartId:view.cartId,summary:view.summary})}

export async function addCartItem(req:Request,res:Response){
  const body=z.object({variantId:z.string().trim().min(1).max(191),quantity:z.number().int().min(1).max(50)}).parse(req.body);noStore(res);const cart=await currentCart(req,res);
  await prisma.$transaction(async tx=>{await lockCart(tx,cart.id);const current=await tx.cartItem.findUnique({where:{cartId_variantId:{cartId:cart.id,variantId:body.variantId}}});const quantity=(current?.quantity||0)+body.quantity;if(quantity>50)throw new HttpError(409,'A maximum of 50 units per pack is allowed.');await validateVariant(tx,body.variantId,quantity);await tx.cartItem.upsert({where:{cartId_variantId:{cartId:cart.id,variantId:body.variantId}},create:{cartId:cart.id,variantId:body.variantId,quantity},update:{quantity}})});
  res.status(200).json(await cartView(cart.id));
}

export async function setCartItemQuantity(req:Request,res:Response){
  const {quantity}=z.object({quantity:z.number().int().min(1).max(50)}).parse(req.body);const variantId=z.string().trim().min(1).max(191).parse(req.params.variantId);noStore(res);const cart=await currentCart(req,res);
  await prisma.$transaction(async tx=>{await lockCart(tx,cart.id);await validateVariant(tx,variantId,quantity);await tx.cartItem.upsert({where:{cartId_variantId:{cartId:cart.id,variantId}},create:{cartId:cart.id,variantId,quantity},update:{quantity}})});
  res.json(await cartView(cart.id));
}

export async function removeCartItem(req:Request,res:Response){const variantId=z.string().trim().min(1).max(191).parse(req.params.variantId);noStore(res);const cart=await currentCart(req,res);await prisma.$transaction(async tx=>{await lockCart(tx,cart.id);await tx.cartItem.deleteMany({where:{cartId:cart.id,variantId}})});res.json(await cartView(cart.id))}
export async function clearCart(req:Request,res:Response){noStore(res);const cart=await currentCart(req,res);await prisma.$transaction(async tx=>{await lockCart(tx,cart.id);await tx.cartItem.deleteMany({where:{cartId:cart.id}})});res.json(await cartView(cart.id))}

export async function mergeGuestCart(req:Request,res:Response){
  if(!req.user)throw new HttpError(401,'Sign in to merge a shopping cart.');noStore(res);const userCart=await currentCart(req,res);const token=req.cookies?.[GUEST_COOKIE] as string|undefined;
  if(!token||!/^[A-Za-z0-9_-]{40,60}$/.test(token)){res.clearCookie(GUEST_COOKIE,{httpOnly:true,secure:env.NODE_ENV==='production',sameSite:'lax',path:'/'});return res.json({...await cartView(userCart.id),merge:{adjusted:[],unavailable:[]}})}
  const guest=await prisma.cart.findUnique({where:{guestSessionHash:guestHash(token)},include:{items:{include:{variant:{include:{product:{include:{category:true}},inventory:true}}}}}});
  if(!guest||guest.status!==CartStatus.ACTIVE||!guest.expiresAt||guest.expiresAt<=new Date()){res.clearCookie(GUEST_COOKIE,{httpOnly:true,secure:env.NODE_ENV==='production',sameSite:'lax',path:'/'});return res.json({...await cartView(userCart.id),merge:{adjusted:[],unavailable:[]}})}
  const adjusted:string[]=[];const unavailable:string[]=[];
  await prisma.$transaction(async tx=>{
    await lockCart(tx,userCart.id);await lockCart(tx,guest.id);
    const variantIds=guest.items.map(i=>i.variantId);if(variantIds.length)await tx.$queryRaw(Prisma.sql`SELECT variantId FROM Inventory WHERE variantId IN (${Prisma.join(variantIds)}) FOR UPDATE`);
    const target=await tx.cartItem.findMany({where:{cartId:userCart.id}});const existingByVariant=new Map(target.map(i=>[i.variantId,i]));
    for(const item of guest.items){const v=item.variant,existing=existingByVariant.get(v.id);const published=v.product.status==='PUBLISHED'&&v.product.category.isActive;const available=Math.max(0,(v.inventory?.quantity||0)-(v.inventory?.reservedQuantity||0));
      if(!published||!v.isActive||v.priceCents===null||available===0){unavailable.push(v.product.name);continue}
      const previous=existing?.quantity||0;if(previous>=available){unavailable.push(v.product.name);continue}
      const quantity=Math.min(50,available,previous+item.quantity);if(quantity<previous+item.quantity)adjusted.push(v.product.name);
      await tx.cartItem.upsert({where:{cartId_variantId:{cartId:userCart.id,variantId:v.id}},create:{cartId:userCart.id,variantId:v.id,quantity},update:{quantity}});
    }
    await tx.cartItem.deleteMany({where:{cartId:guest.id}});await tx.cart.update({where:{id:guest.id},data:{status:CartStatus.MERGED,expiresAt:new Date()}});
  });
  res.clearCookie(GUEST_COOKIE,{httpOnly:true,secure:env.NODE_ENV==='production',sameSite:'lax',path:'/'});res.json({...await cartView(userCart.id),merge:{adjusted,unavailable}});
}
