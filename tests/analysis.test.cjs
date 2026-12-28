const test=require('node:test'),assert=require('node:assert/strict');
const analyze=require('../public/analyze.js');
const profile={foods:{sample:'Raw and cooked salmon · Chicken phở · Salt'},noDairy:true};
test('a flagged dairy ingredient remains a concern even in matched dishes',()=>{
 const r=analyze({type:'grill',evidence:'Salmon, garlic butter and salt'},profile);
 assert(r.dairy&&r.flags.includes('garlic')&&r.hits.includes('salt'));
 assert.equal(r.missing.length,0);
});
test('no automatic approval for extra ingredients',()=>{
 const r=analyze({type:'pho',evidence:'Phở gà, onion, broth, rice noodles'},profile);
 assert.deepEqual(r.hits,['chicken pho']);
 assert(r.flags.includes('onion')&&r.flags.includes('rice'));
 assert(r.missing.includes('chicken thighs'));
});
test('no positive ingredient matches without a list',()=>{
 assert.deepEqual(analyze({type:'raw',evidence:'Salmon'}).hits,[]);
});
test('named sauces do not grant broad soy permission',()=>{
 assert(analyze({type:'raw',evidence:'salmon with soy sauce'},{foods:{s:'Gluten-free soy sauce'}}).flags.includes('soy'));
});
test('bell pepper does not match pepper seasoning',()=>{
 const r=analyze({type:'thai',evidence:'Salmon and bell pepper'},{foods:{s:'Pepper'}});
 assert.deepEqual(r.hits,[]);
 assert(r.flags.includes('bell pepper'));
});
test('separate coconut milk from the dairy warning without clearing the dish',()=>{
 const r=analyze({type:'thai',evidence:'Salmon with coconut milk and curry'},profile);
 assert(!r.dairy&&r.flags.includes('coconut')&&r.flags.includes('curry'));
 assert(analyze({type:'thai',evidence:'Coconut milk, butter'},profile).dairy);
});
