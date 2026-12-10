import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/rfq.mjs';
const details = {
  company:'Acme Metals',name:'R Taylor',email:'buyer@example.com',phone:'713-123-4567',
  grade:'321',thickness:'0.002"',width:'20"',length:"100'",quantity:'2 rolls',
  origin:'No Preference',requirements:'For tool wrap'
};
const request = (body, method='POST')=>new Request('https://metalfoilinc.us/api/rfq',{
  method,headers:{'content-type':'application/json',origin:'https://metalfoilinc.us'},
  ...(method==='POST'?{body:JSON.stringify(body)}:{})
});

test('rejects invalid input',async()=>{
 const resp=await handler(request({...details,email:'not-email'}));
 assert.equal(resp.status,400);
});

test('rejects cross-origin browser requests',async()=>{
 const r=new Request('https://metalfoilinc.us/api/rfq',{method:'POST',headers:{'content-type':'application/json',origin:'https://elsewhere.test'},body:JSON.stringify(details)});
 assert.equal((await handler(r)).status,403);
});

test('fails closed without provider credentials',async()=>{
 const key=process.env.RESEND_API_KEY;const from=process.env.RFQ_FROM_EMAIL;
 delete process.env.RESEND_API_KEY; delete process.env.RFQ_FROM_EMAIL;
 try {assert.equal((await handler(request(details))).status,503)}
 finally {if(key)process.env.RESEND_API_KEY=key;if(from)process.env.RFQ_FROM_EMAIL=from;}
});

test('emails every form field, sets Reply-To, and acknowledges provider acceptance',async()=>{
 const oldFetch=globalThis.fetch;
 const oldKey=process.env.RESEND_API_KEY,oldFrom=process.env.RFQ_FROM_EMAIL;
 process.env.RESEND_API_KEY='re_dummy';process.env.RFQ_FROM_EMAIL='rfq@metalfoilinc.us';
 let call;
 globalThis.fetch=async(url,options)=>{call={url,options};return new Response(JSON.stringify({id:'email_test_123'}),{status:200});};
 try{
  const resp=await handler(request(details));
  assert.equal(resp.status,200);
  assert.equal((await resp.json()).ok,true);
  assert.equal(call.url,'https://api.resend.com/emails');
  const email=JSON.parse(call.options.body);
  assert.deepEqual(email.to,['sales@metalfoil.us']);
  assert.equal(email.reply_to,'buyer@example.com');
  assert.ok(email.text.includes('For tool wrap'));
  for(const key of ['Acme Metals','R Taylor','713-123-4567','0.002"','20"',"100'",'2 rolls'])assert.ok(email.text.includes(key));
 }finally{
  globalThis.fetch=oldFetch;
  if(oldKey)process.env.RESEND_API_KEY=oldKey;else delete process.env.RESEND_API_KEY;
  if(oldFrom)process.env.RFQ_FROM_EMAIL=oldFrom;else delete process.env.RFQ_FROM_EMAIL;
 }
});

test('does not tell buyers an unsuccessful provider request was sent',async()=>{
 const oldFetch=globalThis.fetch;
 process.env.RESEND_API_KEY='re_dummy';process.env.RFQ_FROM_EMAIL='rfq@metalfoilinc.us';
 globalThis.fetch=async()=>new Response('blocked',{status:403});
 try{
   const resp=await handler(request(details));
   assert.equal(resp.status,502);
   assert.equal((await resp.json()).ok,undefined);
 }finally{
  globalThis.fetch=oldFetch;delete process.env.RESEND_API_KEY;delete process.env.RFQ_FROM_EMAIL;
 }
});
