import 'dotenv/config';
import { ProductStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';

const categories=[
  {name:'Vegetable Powders',slug:'powders',sortOrder:1},
  {name:'Vegetable Flakes & Slices',slug:'flakes-slices',sortOrder:2},
  {name:'Vegetable Chips',slug:'vegetable-chips',sortOrder:3},
  {name:'Fruits',slug:'fruits',sortOrder:4},
];
const products=[
  ['Onion Powder','FGE-ONP-001','onion-powder','powders','Dehydrated onion powder.','onion-powder.jpg'],
  ['Garlic Powder','FGE-GAP-001','garlic-powder','powders','Dehydrated garlic powder.','garlic-powder.jpg'],
  ['Ginger Powder','FGE-GIP-001','ginger-powder','powders','Dehydrated ginger powder.','ginger-powder.jpg'],
  ['Green Chilli Powder','FGE-GCP-001','green-chilli-powder','powders','Dehydrated green chilli powder.','green-chilli-powder.jpg'],
  ['Tomato Powder','FGE-TOP-001','tomato-powder','powders','Dehydrated tomato powder.','tomato-powder.jpg'],
  ['Onion Flakes','FGE-ONF-001','onion-flakes','flakes-slices','Dehydrated onion flakes.','onion-flakes.jpg'],
  ['Garlic Flakes','FGE-GAF-001','garlic-flakes','flakes-slices','Dehydrated garlic flakes.','garlic-flakes.jpg'],
  ['Ginger Slices','FGE-GIS-001','ginger-slices','flakes-slices','Dehydrated ginger pieces and slices.','ginger-slices.jpg'],
  ['Green Chilli Flakes','FGE-GCF-001','green-chilli-flakes','flakes-slices','Dehydrated green chilli flakes.','green-chilli-flakes.jpg'],
  ['Tomato Flakes','FGE-TOF-001','tomato-flakes','flakes-slices','Dehydrated tomato flakes.','tomato-flakes.jpg'],
  ['Potato Chips','FGE-POT-001','potato-chips','vegetable-chips','Potato chips.','vegetable-chips.jpg'],
  ['Raw Banana Chips','FGE-RBC-001','raw-banana-chips','vegetable-chips','Raw banana chips.','vegetable-chips.jpg'],
  ['Bhindi Chips','FGE-BHC-001','bhindi-chips','vegetable-chips','Bhindi (okra) chips.','vegetable-chips.jpg'],
  ['Sweet Potato Chips','FGE-SPC-001','sweet-potato-chips','vegetable-chips','Sweet potato chips.','vegetable-chips.jpg'],
  ['Carrot Chips','FGE-CAC-001','carrot-chips','vegetable-chips','Carrot chips.','vegetable-chips.jpg'],
  ['Beetroot Chips','FGE-BEC-001','beetroot-chips','vegetable-chips','Beetroot chips.','vegetable-chips.jpg'],
  ['Karela Chips','FGE-KAC-001','karela-chips','vegetable-chips','Karela (bitter gourd) chips.','vegetable-chips.jpg'],
  ['Mango Slices','FGE-MAS-001','mango-slices','fruits','Dehydrated mango slices.','mango-slices.jpg'],
] as const;

async function main(){
  const categoryIds=new Map<string,string>();
  for(const category of categories){const row=await prisma.category.upsert({where:{slug:category.slug},create:category,update:{name:category.name,sortOrder:category.sortOrder,isActive:true}});categoryIds.set(category.slug,row.id);}
  for(const [name,sku,slug,categorySlug,shortDescription,image] of products){
    const product=await prisma.product.upsert({where:{slug},create:{name,sku,slug,categoryId:categoryIds.get(categorySlug)!,shortDescription,status:ProductStatus.PUBLISHED},update:{name,shortDescription,status:ProductStatus.PUBLISHED}});
    if(!await prisma.productImage.findFirst({where:{productId:product.id,imageUrl:`/images/fge/${image}`} }))await prisma.productImage.create({data:{productId:product.id,imageUrl:`/images/fge/${image}`,altText:`${name} product image`}});
    const variantSku=`${sku}-PACK-01`;let variant=await prisma.productVariant.findUnique({where:{sku:variantSku}});
    if(!variant)variant=await prisma.productVariant.create({data:{productId:product.id,sku:variantSku,packLabel:'Pack size and price to be confirmed',priceCents:null,isActive:false}});
    if(!await prisma.inventory.findUnique({where:{variantId:variant.id}}))await prisma.inventory.create({data:{variantId:variant.id,quantity:0,lowStockThreshold:5}});
  }
  console.log(`Seeded ${products.length} FGE catalog products.`);
}
main().finally(()=>prisma.$disconnect());
