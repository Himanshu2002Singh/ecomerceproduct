import type { Category, Product } from '@/types';

const categories:Category[]=[
  {id:'category-powders',name:'Vegetable Powders',slug:'powders',description:'Dehydrated vegetable powders.',image_url:null,sort_order:1,is_active:true},
  {id:'category-flakes',name:'Vegetable Flakes & Slices',slug:'flakes-slices',description:'Dehydrated vegetable flakes and slices.',image_url:null,sort_order:2,is_active:true},
  {id:'category-chips',name:'Vegetable Chips',slug:'vegetable-chips',description:'Vegetable chip products.',image_url:'/images/fge/vegetable-chips.jpg',sort_order:3,is_active:true},
  {id:'category-fruits',name:'Fruits',slug:'fruits',description:'Dehydrated fruit products.',image_url:'/images/fge/mango-slices.jpg',sort_order:4,is_active:true},
];

const source:Array<[string,string,string,string,string,string]>=[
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
];

const categoryBySlug=new Map(categories.map(category=>[category.slug,category]));
const products:Product[]=source.map(([name,sku,slug,categorySlug,description,image],index)=>{
  const category=categoryBySlug.get(categorySlug)!;
  return {id:`static-${slug}`,name,sku,slug,category_id:category.id,category,short_description:description,description,ingredients:[],benefits:[],applications:[],search_keywords:[name,category.name],is_featured:index<4,is_bestseller:false,status:'published',images:[{id:`image-${slug}`,image_url:`/images/fge/${image}`,alt_text:`${name} product image`,sort_order:0,is_primary:true}],variants:[{id:`variant-${slug}`,sku:`${sku}-PACK-01`,pack_label:'Pack details and price to be confirmed',net_weight:null,price_cents:null,original_price_cents:null,inventory_quantity:0,is_active:false}]};
});

export const staticCategories=categories;
export const staticProducts=products;
export function staticHomepage(){return {categories,featuredProducts:products.slice(0,4),bestsellerProducts:[],newArrivals:[],promotions:[],testimonials:[]}}
