import { ProductStatus } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';

const includeCatalog = {
  category: { select: { id: true, name: true, slug: true, description: true, imageUrl: true, sortOrder: true, parentId: true } },
  images: { orderBy: [{ isPrimary: 'desc' as const }, { sortOrder: 'asc' as const }] },
  variants: { where: { isActive: true }, include: { inventory: true } },
};
type CatalogProduct=Prisma.ProductGetPayload<{include:typeof includeCatalog}>;
const categoryView=(c:{id:string;name:string;slug:string;description:string|null;imageUrl:string|null;sortOrder:number;parentId?:string|null;isActive?:boolean})=>({id:c.id,name:c.name,slug:c.slug,description:c.description,image_url:c.imageUrl,sort_order:c.sortOrder,parent_id:c.parentId??null,is_active:c.isActive??true});

function mapProduct(product:CatalogProduct){
  return {
    id:product.id,name:product.name,sku:product.sku,slug:product.slug,category_id:product.categoryId,
    category:product.category&&categoryView(product.category),short_description:product.shortDescription,description:product.description,
    ingredients:product.ingredients??[],benefits:product.benefits??[],applications:product.applications??[],
    specifications:product.specifications as Record<string,string|number|boolean|string[]>|null,
    search_keywords:product.searchKeywords?.split(',').map(s=>s.trim()).filter(Boolean)??[],seo_title:product.seoTitle,seo_description:product.seoDescription,
    is_featured:product.isFeatured,is_bestseller:product.isBestseller,status:product.status.toLowerCase(),
    images:product.images.map(image=>({id:image.id,image_url:image.imageUrl,alt_text:image.altText,sort_order:image.sortOrder,is_primary:image.isPrimary})),
    variants:product.variants.map(variant=>({id:variant.id,sku:variant.sku,pack_label:variant.packLabel,net_weight:variant.netWeight,price_cents:variant.priceCents,original_price_cents:variant.originalPriceCents,inventory_quantity:Math.max(0,(variant.inventory?.quantity??0)-(variant.inventory?.reservedQuantity??0)),is_active:variant.isActive})),
  };
}

export async function getCategories(_req:import('express').Request,res:import('express').Response){
  const rows=await prisma.category.findMany({where:{isActive:true},orderBy:[{sortOrder:'asc'},{name:'asc'}]});
  res.json({categories:rows.map(categoryView)});
}

export async function getCategory(req:import('express').Request,res:import('express').Response){
  const slug=z.string().trim().min(1).max(140).parse(req.params.slug);
  const category=await prisma.category.findFirst({where:{slug,isActive:true}});
  if(!category)return res.status(404).json({error:'Category not found.'});
  res.json({category:categoryView(category)});
}

export async function getProducts(req:import('express').Request,res:import('express').Response){
  const query=z.object({
    category:z.string().trim().max(140).optional(),search:z.string().trim().max(120).optional(),
    featured:z.coerce.boolean().optional(),bestsellers:z.coerce.boolean().optional(),
    sort:z.enum(['name','newest','price-asc','price-desc','featured']).default('name'),
    page:z.coerce.number().int().min(1).max(10000).default(1),pageSize:z.coerce.number().int().min(1).max(48).default(12),
    minPrice:z.coerce.number().int().min(0).optional(),maxPrice:z.coerce.number().int().min(0).optional(),inStock:z.coerce.boolean().optional(),
  }).refine(v=>v.minPrice===undefined||v.maxPrice===undefined||v.minPrice<=v.maxPrice,{message:'Minimum price must not exceed maximum price.'}).parse(req.query);
  const variantWhere:Prisma.ProductVariantWhereInput={isActive:true,
    ...(query.minPrice!==undefined||query.maxPrice!==undefined?{priceCents:{not:null,...(query.minPrice!==undefined?{gte:query.minPrice}:{}),...(query.maxPrice!==undefined?{lte:query.maxPrice}:{})}}:{}),
    ...(query.inStock?{inventory:{is:{quantity:{gt:0}}}}:{}),
  };
  const where:Prisma.ProductWhereInput={
    status:ProductStatus.PUBLISHED,category:{isActive:true,...(query.category?{slug:query.category}:{})},
    ...(query.search?{OR:[{name:{contains:query.search}},{sku:{contains:query.search}},{shortDescription:{contains:query.search}},{description:{contains:query.search}},{searchKeywords:{contains:query.search}}]}:{}),
    ...(query.featured?{isFeatured:true}:{}),...(query.bestsellers?{isBestseller:true}:{}),
    ...(query.minPrice!==undefined||query.maxPrice!==undefined||query.inStock?{variants:{some:variantWhere}}:{}),
  };
  const priceSort=query.sort==='price-asc'||query.sort==='price-desc';
  const [total,rows]=await Promise.all([
    prisma.product.count({where}),
    priceSort? (async()=>{
      const joinConditions:Prisma.Sql[]=[Prisma.sql`pv.productId = p.id`,Prisma.sql`pv.isActive = 1`,Prisma.sql`pv.priceCents IS NOT NULL`];
      if(query.minPrice!==undefined)joinConditions.push(Prisma.sql`pv.priceCents >= ${query.minPrice}`);
      if(query.maxPrice!==undefined)joinConditions.push(Prisma.sql`pv.priceCents <= ${query.maxPrice}`);
      const filters:Prisma.Sql[]=[Prisma.sql`p.status = ${ProductStatus.PUBLISHED}`,Prisma.sql`c.isActive = 1`];
      if(query.category)filters.push(Prisma.sql`c.slug = ${query.category}`);
      if(query.featured)filters.push(Prisma.sql`p.isFeatured = 1`);
      if(query.bestsellers)filters.push(Prisma.sql`p.isBestseller = 1`);
      if(query.search){const term=query.search;filters.push(Prisma.sql`(LOCATE(LOWER(${term}), LOWER(p.name)) > 0 OR LOCATE(LOWER(${term}), LOWER(p.sku)) > 0 OR LOCATE(LOWER(${term}), LOWER(COALESCE(p.shortDescription, ''))) > 0 OR LOCATE(LOWER(${term}), LOWER(COALESCE(p.description, ''))) > 0 OR LOCATE(LOWER(${term}), LOWER(COALESCE(p.searchKeywords, ''))) > 0)`);}
      if(query.minPrice!==undefined||query.maxPrice!==undefined||query.inStock)filters.push(Prisma.sql`pv.id IS NOT NULL`);
      const inventoryJoin=query.inStock?Prisma.sql`LEFT JOIN Inventory i ON i.variantId = pv.id AND i.quantity > 0` : Prisma.empty;
      if(query.inStock)filters.push(Prisma.sql`i.variantId IS NOT NULL`);
      const direction=query.sort==='price-desc'?Prisma.sql`DESC`:Prisma.sql`ASC`;
      const offset=(query.page-1)*query.pageSize;
      const ids=await prisma.$queryRaw<Array<{id:string}>>(Prisma.sql`
        SELECT p.id
        FROM Product p
        INNER JOIN Category c ON c.id = p.categoryId
        LEFT JOIN ProductVariant pv ON ${Prisma.join(joinConditions,' AND ')}
        ${inventoryJoin}
        WHERE ${Prisma.join(filters,' AND ')}
        GROUP BY p.id, p.name
        ORDER BY (MIN(pv.priceCents) IS NULL) ASC, MIN(pv.priceCents) ${direction}, p.name ASC
        LIMIT ${query.pageSize} OFFSET ${offset}
      `);
      if(!ids.length)return [];
      const found=await prisma.product.findMany({where:{...where,id:{in:ids.map(r=>r.id)}},include:{...includeCatalog,variants:{where:variantWhere,include:{inventory:true}}}});
      const byId=new Map(found.map(p=>[p.id,p]));return ids.map(r=>byId.get(r.id)).filter((p):p is NonNullable<typeof p>=>Boolean(p));
    })():prisma.product.findMany({where,include:{...includeCatalog,variants:{where:variantWhere,include:{inventory:true}}},orderBy:query.sort==='newest'?{createdAt:'desc'}:query.sort==='featured'?[{isFeatured:'desc'},{createdAt:'desc'}]:{name:'asc'},skip:(query.page-1)*query.pageSize,take:query.pageSize}),
  ]);
  res.json({products:rows.map(mapProduct),page:query.page,pageSize:query.pageSize,total,pageCount:Math.ceil(total/query.pageSize)});
}

export async function getSearchSuggestions(req:import('express').Request,res:import('express').Response){
  const {q}=z.object({q:z.string().trim().min(1).max(80)}).parse(req.query);
  const products=await prisma.product.findMany({where:{status:ProductStatus.PUBLISHED,category:{isActive:true},OR:[{name:{contains:q}},{sku:{contains:q}},{shortDescription:{contains:q}},{searchKeywords:{contains:q}}]},select:{name:true,slug:true,sku:true},orderBy:{name:'asc'},take:6});
  res.json({suggestions:products});
}

export async function getRelatedProducts(req:import('express').Request,res:import('express').Response){
  const {slug}=z.object({slug:z.string().trim().min(1).max(200)}).parse(req.params);const {limit}=z.object({limit:z.coerce.number().int().min(1).max(12).default(4)}).parse(req.query);
  const product=await prisma.product.findFirst({where:{slug,status:ProductStatus.PUBLISHED,category:{isActive:true}},select:{id:true,categoryId:true}});
  if(!product)return res.status(404).json({error:'Product not found.'});
  const rows=await prisma.product.findMany({where:{id:{not:product.id},categoryId:product.categoryId,status:ProductStatus.PUBLISHED,category:{isActive:true}},include:includeCatalog,orderBy:[{isFeatured:'desc'},{createdAt:'desc'}],take:limit});
  res.json({products:rows.map(mapProduct)});
}

export async function getHomepage(_req:import('express').Request,res:import('express').Response){
  const [categories,featuredRows,bestsellerRows,newRows,content]=await Promise.all([
    prisma.category.findMany({where:{isActive:true},orderBy:{sortOrder:'asc'},take:8}),
    prisma.product.findMany({where:{status:ProductStatus.PUBLISHED,isFeatured:true,category:{isActive:true}},include:includeCatalog,orderBy:{createdAt:'desc'},take:8}),
    prisma.product.findMany({where:{status:ProductStatus.PUBLISHED,isBestseller:true,category:{isActive:true}},include:includeCatalog,orderBy:{createdAt:'desc'},take:8}),
    prisma.product.findMany({where:{status:ProductStatus.PUBLISHED,category:{isActive:true}},include:includeCatalog,orderBy:{createdAt:'desc'},take:8}),
    prisma.siteSetting.findMany({where:{isPublic:true,key:{in:['homepage_promotions','homepage_testimonials']}},select:{key:true,value:true}}),
  ]);
  res.json({categories:categories.map(categoryView),featuredProducts:featuredRows.map(mapProduct),bestsellerProducts:bestsellerRows.map(mapProduct),newArrivals:newRows.map(mapProduct),promotions:content.find(s=>s.key==='homepage_promotions')?.value??[],testimonials:content.find(s=>s.key==='homepage_testimonials')?.value??[]});
}

export async function getAboutPage(_req:import('express').Request,res:import('express').Response){const setting=await prisma.siteSetting.findFirst({where:{key:'about_page',isPublic:true},select:{value:true}});res.json({content:setting?.value??null});}
export async function submitContactInquiry(req:import('express').Request,res:import('express').Response){const value=z.object({name:z.string().trim().min(2).max(160),email:z.string().trim().email().max(254),phone:z.string().trim().max(30).optional().or(z.literal('')),subject:z.string().trim().min(2).max(200),message:z.string().trim().min(10).max(10000)}).parse(req.body);const inquiry=await prisma.contactInquiry.create({data:{...value,email:value.email.toLowerCase(),phone:value.phone||null}});res.status(201).json({inquiry:{id:inquiry.id,status:inquiry.status}});}
export async function subscribeNewsletter(req:import('express').Request,res:import('express').Response){const {email}=z.object({email:z.string().trim().email().max(254).transform(v=>v.toLowerCase())}).parse(req.body);await prisma.newsletterSubscription.upsert({where:{email},create:{email},update:{}});res.status(201).json({subscribed:true});}

export async function getProduct(req:import('express').Request,res:import('express').Response){const product=await prisma.product.findFirst({where:{slug:z.string().max(200).parse(req.params.slug),status:ProductStatus.PUBLISHED,category:{isActive:true}},include:includeCatalog});if(!product)return res.status(404).json({error:'Product not found.'});res.json({product:mapProduct(product)});}
