import assert from 'node:assert/strict';
import test from 'node:test';
import { categorySchema, productSchema } from '../../backend/dist/validators/schemas.js';

test('product catalog schema accepts validated search terms, SEO and specifications',()=>{
  const parsed=productSchema.parse({name:'Green peas',sku:'FGE-PEA-01',slug:'green-peas',categoryId:'category_1',searchKeywords:['green peas','dried'],specifications:{origin:'India',protein:'high',organic:true,uses:['soups','snacks']},seoTitle:'Green peas | FGE',seoDescription:'Dried green peas.'});
  assert.deepEqual(parsed.searchKeywords,['green peas','dried']);
  assert.equal(parsed.specifications?.organic,true);
  assert.equal(parsed.seoTitle,'Green peas | FGE');
});

test('product schema rejects malformed slugs, overlong keywords and invalid specification keys',()=>{
  const base={name:'Green peas',sku:'FGE-PEA-01',slug:'Green Peas',categoryId:'category_1'};
  assert.equal(productSchema.safeParse(base).success,false);
  assert.equal(productSchema.safeParse({...base,slug:'green-peas',searchKeywords:['x'.repeat(81)]}).success,false);
  assert.equal(productSchema.safeParse({...base,slug:'green-peas',specifications:{'': 'invalid'}}).success,false);
});

test('category schema validates hierarchy metadata and safe URL slugs',()=>{
  const parsed=categorySchema.parse({name:'Vegetable powders',slug:'vegetable-powders',parentId:'parent_123',sortOrder:4,isActive:true});
  assert.equal(parsed.parentId,'parent_123');
  assert.equal(parsed.sortOrder,4);
  assert.equal(categorySchema.safeParse({name:'Fresh',slug:'../admin'}).success,false);
});
