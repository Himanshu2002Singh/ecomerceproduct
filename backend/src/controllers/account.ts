import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { HttpError } from '../utils/http.js';
import { addressSchema } from '../validators/schemas.js';
import { profileSchema } from '../validators/account.js';

const splitName=(fullName:string)=>{const parts=fullName.trim().split(/\s+/);return {firstName:parts.shift()||'',lastName:parts.join(' ')}};
const profileView=(user:{id:string;email:string;fullName:string;phone:string|null;createdAt:Date;updatedAt:Date})=>({id:user.id,email:user.email,...splitName(user.fullName),fullName:user.fullName,phone:user.phone||'',createdAt:user.createdAt,updatedAt:user.updatedAt});

export async function getProfile(req:import('express').Request,res:import('express').Response){
  const user=await prisma.user.findUnique({where:{id:req.user!.id},select:{id:true,email:true,fullName:true,phone:true,createdAt:true,updatedAt:true}});
  if(!user)throw new HttpError(404,'Customer account not found.');res.json({profile:profileView(user)});
}

export async function updateProfile(req:import('express').Request,res:import('express').Response){
  const value=profileSchema.parse(req.body);const fullName=`${value.firstName} ${value.lastName}`.trim().slice(0,160);
  const user=await prisma.user.update({where:{id:req.user!.id},data:{fullName,phone:value.phone},select:{id:true,email:true,fullName:true,phone:true,createdAt:true,updatedAt:true}});
  res.json({profile:profileView(user)});
}

const addressView=(a:{id:string;fullName:string;phone:string;addressLine1:string;addressLine2:string|null;city:string;state:string;postalCode:string;country:string;addressType:'HOME'|'OFFICE'|'OTHER';isDefault:boolean;createdAt:Date;updatedAt:Date})=>({id:a.id,full_name:a.fullName,phone:a.phone,address_line_1:a.addressLine1,address_line_2:a.addressLine2,city:a.city,state:a.state,postal_code:a.postalCode,country:a.country,address_type:a.addressType.toLowerCase(),is_default:a.isDefault,created_at:a.createdAt,updated_at:a.updatedAt});
const addressData=(a:z.infer<typeof addressSchema>)=>({fullName:a.fullName,phone:a.phone,addressLine1:a.addressLine1,addressLine2:a.addressLine2||null,city:a.city,state:a.state,postalCode:a.postalCode,country:a.country,addressType:a.addressType});

export async function listAddresses(req:import('express').Request,res:import('express').Response){const rows=await prisma.address.findMany({where:{userId:req.user!.id},orderBy:[{isDefault:'desc'},{createdAt:'desc'}]});res.json({addresses:rows.map(addressView)});}

export async function createAddress(req:import('express').Request,res:import('express').Response){
  const value=addressSchema.parse(req.body);const userId=req.user!.id;
  const row=await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM User WHERE id=${userId} FOR UPDATE`);
    const anyExisting=await tx.address.findFirst({where:{userId},select:{id:true}});
    if(value.isDefault||!anyExisting)await tx.address.updateMany({where:{userId,isDefault:true},data:{isDefault:false}});
    return tx.address.create({data:{userId,...addressData(value),isDefault:value.isDefault??!anyExisting}});
  });res.status(201).json({address:addressView(row)});
}

export async function updateAddress(req:import('express').Request,res:import('express').Response){
  const id=z.string().min(1).max(191).parse(req.params.id);const value=addressSchema.parse(req.body);const userId=req.user!.id;
  const row=await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM User WHERE id=${userId} FOR UPDATE`);
    const existing=await tx.address.findFirst({where:{id,userId},select:{id:true}});if(!existing)throw new HttpError(404,'Address not found.');
    if(value.isDefault)await tx.address.updateMany({where:{userId,isDefault:true,NOT:{id}},data:{isDefault:false}});
    return tx.address.update({where:{id},data:{...addressData(value),isDefault:value.isDefault??undefined}});
  });res.json({address:addressView(row)});
}

export async function setDefaultAddress(req:import('express').Request,res:import('express').Response){
  const id=z.string().min(1).max(191).parse(req.params.id);const userId=req.user!.id;
  const row=await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM User WHERE id=${userId} FOR UPDATE`);
    const owned=await tx.address.findFirst({where:{id,userId},select:{id:true}});if(!owned)throw new HttpError(404,'Address not found.');
    await tx.address.updateMany({where:{userId,isDefault:true},data:{isDefault:false}});
    return tx.address.update({where:{id},data:{isDefault:true}});
  });res.json({address:addressView(row)});
}

export async function deleteAddress(req:import('express').Request,res:import('express').Response){
  const id=z.string().min(1).max(191).parse(req.params.id);const userId=req.user!.id;
  await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM User WHERE id=${userId} FOR UPDATE`);
    const row=await tx.address.findFirst({where:{id,userId},select:{id:true,isDefault:true}});if(!row)throw new HttpError(404,'Address not found.');
    await tx.address.delete({where:{id}});
    if(row.isDefault){const next=await tx.address.findFirst({where:{userId},orderBy:{createdAt:'desc'}});if(next)await tx.address.update({where:{id:next.id},data:{isDefault:true}});}
  });res.status(204).end();
}
