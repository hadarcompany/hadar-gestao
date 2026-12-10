import test from "node:test";
import assert from "node:assert/strict";
import { validateFiles, validateSubmission, materialAssignee, MATERIAL_MAX_FILE, MATERIAL_MAX_TOTAL } from "../lib/materials/policy";
import { instanceBrand } from "../lib/instance-brand";
import { materialTicket, materialReference, parseMaterialReference } from "../lib/materials/storage";
import { loadRouteModule } from "./helpers/route-module";
import { NextRequest } from "next/server";
test("each answer routes to the designated Insider teammate",()=>{
  const env={MATERIALS_EDITOR_EMAIL:"guilherme@example.invalid",MATERIALS_READY_EMAIL:"daniela@example.invalid"};
  assert.equal(materialAssignee(true,env),env.MATERIALS_EDITOR_EMAIL);
  assert.equal(materialAssignee(false,env),env.MATERIALS_READY_EMAIL);
  assert.throws(()=>materialAssignee(true,{}));
  assert.throws(()=>validateSubmission({observations:"Some text",needsEditing:"false"}));
  assert.deepEqual(validateSubmission({observations:" Test material ",needsEditing:false}),{observations:"Test material",needsEditing:false});
});
test("original media and binary attachments keep size, count and total bounds",()=>{
  const file={name:"image.png",mime:"image/png",bytes:20*1024**2};
  assert.deepEqual(validateFiles([file]),[file]);
  assert.equal(validateFiles([{name:"movie.mp4",mime:"video/mp4",bytes:200*1024**2}]).length,1);
  for(const input of [[{...file,bytes:0}],[{...file,bytes:MATERIAL_MAX_FILE+1}],[{...file,name:"video.MOV",mime:"video/quicktime",bytes:MATERIAL_MAX_FILE+1}],Array(11).fill(file)]) assert.throws(()=>validateFiles(input));
  for(const [name,mime] of [["video.MOV","video/quicktime"],["movie.mp4","video/mp4"],["audio.ogg","audio/ogg"],["audio.mp3","audio/mpeg"],["image.png","image/png"],["archive.zip","application/zip"]]) {
    assert.equal(validateFiles([{name,mime,bytes:MATERIAL_MAX_FILE}])[0].bytes,1024**3);
    assert.throws(()=>validateFiles([{name,mime,bytes:MATERIAL_MAX_FILE+1}]),/1 GB/);
  }
  const large={name:"movie.mp4",mime:"video/mp4",bytes:MATERIAL_MAX_FILE};
  assert.equal(MATERIAL_MAX_TOTAL,2*1024**3);
  assert.equal(validateFiles([large,large]).length,2);
  assert.throws(()=>validateFiles([large,large,{...file,bytes:1}]),/2 GB/);
  assert.equal(validateFiles([{...file,name:"../x\r\n.png"}])[0].name,".._x__.png");
});

test("MOV, documents, archives and unknown formats are original binary downloads",()=>{
  for(const [name,mime] of [["IMG_8056.MOV","video/quicktime"],["film.MOV",""],["audio.wav","audio/wav"],["brief.pdf","application/pdf"],["brief.docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document"],["design.psd","image/vnd.adobe.photoshop"],["photos.zip","application/zip"],["icon.svg","image/svg+xml"],["page.html","text/html"],["app.js","text/javascript"],["file.unknown",""],["__proto__",""],["file.constructor",""]]) {
    assert.deepEqual(validateFiles([{name,mime,bytes:48*1024**2}]),[{name,mime:"application/octet-stream",bytes:48*1024**2}]);
  }
  assert.equal(validateFiles([{name:"photo.PNG",mime:"",bytes:20}])[0].mime,"image/png");
  assert.equal(validateFiles([{name:"IMG_8056.MOV",mime:"application/octet-stream",bytes:200*1024**2}])[0].mime,"application/octet-stream");
  assert.throws(()=>validateFiles([{name:"bad",mime:null,bytes:10}]));
});
test("Hadar branding remains the default",()=>{
  const previous=process.env.INSTANCE_BRAND;
  try{delete process.env.INSTANCE_BRAND;assert.equal(instanceBrand(),"hadar");process.env.INSTANCE_BRAND="insider";assert.equal(instanceBrand(),"insider");process.env.INSTANCE_BRAND="unexpected";assert.equal(instanceBrand(),"hadar");}
  finally{if(previous===undefined)delete process.env.INSTANCE_BRAND;else process.env.INSTANCE_BRAND=previous;}
});

test("new binary references and existing media share bounded signed storage paths",()=>{
  const before={secret:process.env.MATERIALS_STORAGE_SECRET,url:process.env.MATERIALS_STORAGE_URL};
  try{
    process.env.MATERIALS_STORAGE_SECRET="test-only-key-".repeat(4);process.env.MATERIALS_STORAGE_URL="https://storage.example.invalid/";
    for(const [mime,ext] of [["application/octet-stream","bin"],["video/mp4","mp4"],["image/png","png"]]){
      const asset={id:"asset",path:`1234567890abcdef/12345678-1234-4234-9234-123456789abc.${ext}`,name:"IMG_8056.MOV",mime,bytes:100};
      assert.ok(materialTicket(asset,"upload"));assert.deepEqual(parseMaterialReference(materialReference(asset)),asset);
      assert.throws(()=>materialTicket({...asset,path:"../../other.bin"},"read"));
    }
    assert.throws(()=>materialTicket({id:"asset",path:"1234567890abcdef/12345678-1234-4234-9234-123456789abc.bin",name:"unsafe",mime:"text/html",bytes:20},"read"));
  }finally{
    if(before.secret===undefined)delete process.env.MATERIALS_STORAGE_SECRET;else process.env.MATERIALS_STORAGE_SECRET=before.secret;
    if(before.url===undefined)delete process.env.MATERIALS_STORAGE_URL;else process.env.MATERIALS_STORAGE_URL=before.url;
  }
});

test("binary attachments download under their original name, even when inline is requested",async()=>{
  const payload=Buffer.from("original MOV, SVG or other file bytes");let reads=0;
  const asset={id:"asset",path:"1234567890abcdef/12345678-1234-4234-9234-123456789abc.bin",name:"IMG_8056.MOV",mime:"application/octet-stream",bytes:payload.length};
  const record={taskId:"task",data:"vps-material:fixture",fileName:asset.name,mimeType:asset.mime};
  const route=loadRouteModule("app/api/tasks/[id]/attachments/[attachmentId]/route.ts",{
    "@/lib/supabase/get-server-auth":{getServerAuth:async()=>({id:"member"})},"@/lib/api-guard":{guardApiRequest:async()=>null},
    "@/lib/prisma":{prisma:{taskAttachment:{findUnique:async()=>record}}},
    "@/lib/materials/storage":{parseMaterialReference:()=>asset,materialRead:()=>"https://storage.example.invalid/v1/read"},
  },{fetch:async()=>{reads++;return new Response(payload,{headers:{"Content-Type":"text/html","Content-Length":String(payload.length)}});}});
  const response=await route.GET(new NextRequest("https://app.example.invalid/api/tasks/task/attachments/asset?inline=1"),{params:Promise.resolve({id:"task",attachmentId:"asset"})});
  assert.equal(response.status,200);assert.equal(response.headers.get("content-type"),"application/octet-stream");
  assert.match(response.headers.get("content-disposition")!,/^attachment;.*IMG_8056\.MOV/);
  assert.equal(response.headers.get("x-content-type-options"),"nosniff");assert.deepEqual(Buffer.from(await response.arrayBuffer()),payload);
  record.taskId="other-task";
  assert.equal((await route.GET(new NextRequest("https://app.example.invalid/api/tasks/task/attachments/asset"),{params:Promise.resolve({id:"task",attachmentId:"asset"})})).status,404);
  assert.equal(reads,1);
});

test("large original downloads redirect only after task access checks",async()=>{
  const asset={id:"asset",path:"1234567890abcdef/12345678-1234-4234-9234-123456789abc.bin",name:"old.MOV",mime:"application/octet-stream",bytes:1024**3};
  const record={taskId:"task",data:"vps-material:fixture",fileName:"Vídeo do cliente.MOV",mimeType:asset.mime};
  let reads=0,denied=false,anonymous=false;
  const route=loadRouteModule("app/api/tasks/[id]/attachments/[attachmentId]/route.ts",{
    "@/lib/supabase/get-server-auth":{getServerAuth:async()=>anonymous?null:({id:"member"})},
    "@/lib/api-guard":{guardApiRequest:async()=>denied?Response.json({error:"denied"},{status:403}):null},
    "@/lib/prisma":{prisma:{taskAttachment:{findUnique:async()=>record}}},
    "@/lib/materials/storage":{parseMaterialReference:()=>asset,materialRead:(value:any)=>{reads++;assert.equal(value.name,record.fileName);return "https://storage.example.invalid/v1/read?ticket=signed";}},
  },{fetch:async()=>{throw new Error("Large files must not pass through the application proxy");}});
  const request=()=>route.GET(new NextRequest("https://app.example.invalid/api/tasks/task/attachments/asset?inline=1"),{params:Promise.resolve({id:"task",attachmentId:"asset"})});
  const response=await request();assert.equal(response.status,307);assert.match(response.headers.get("location")!,/^https:\/\/storage.example.invalid\//);assert.equal(response.headers.get("cache-control"),"private, no-store");
  denied=true;assert.equal((await request()).status,403);denied=false;record.taskId="other";assert.equal((await request()).status,404);anonymous=true;assert.equal((await request()).status,401);assert.equal(reads,1);
});
