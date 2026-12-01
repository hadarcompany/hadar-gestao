// Disposable database only. Never use this test with a real agency database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { loadRouteModule } from "../tests/helpers/route-module";
const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.hostname,"127.0.0.1");assert.equal(url.port,"16544");assert.equal(url.pathname,"/workflow_test_20261203");
const db=new PrismaClient({datasourceUrl:url.href});
async function main(){
 assert.equal(await db.user.count(),0,"Require an empty disposable test database");
 const [ana,bob,outsider]=await Promise.all(["Ana Silva","Bob Souza","Carlos Admin"].map((name,index)=>db.user.create({data:{name,email:`chat${index}@example.invalid`,password:"no-real-auth",role:index===2?"ADMIN":"MEMBER"}})));
 let current:typeof ana|null=ana;
 const route=loadRouteModule("app/api/team-chat/route.ts",{"@/lib/prisma":{prisma:db},"@/lib/workflows/http":{workflowAuth:async()=>current?{auth:current}:{response:Response.json({error:"Unauthorized"},{status:401})},text:(value:unknown,max:number,required=false)=>{if(typeof value!=="string"||value.length>max||(required&&!value.trim()))throw Error("Invalid field");return value.trim();}},"@/lib/media":{withMedia:async(value:unknown)=>value}});
 const post=(body:unknown)=>route.POST(new Request("https://test.invalid/api/team-chat",{method:"POST",body:JSON.stringify(body),headers:{"Content-Type":"application/json"}}));
 const get=(query="")=>route.GET(new Request("https://test.invalid/api/team-chat"+query));
 const groupId=randomUUID(),group={content:"Olá @BobSouza",requestId:groupId};
 const groupRace=await Promise.all([post(group),post(group)]);assert.ok(groupRace.every(r=>r.status===201));assert.equal(await db.teamMessage.count(),1);assert.equal(await db.notification.count({where:{userId:bob.id,type:"MENTION"}}),1);
 const directId=randomUUID(),direct={peerId:bob.id,content:"Mensagem privada @CarlosAdmin",requestId:directId};
 const race=await Promise.all([post(direct),post(direct)]);assert.ok(race.every(r=>r.status===201));const message=await race[0].json();assert.equal(await db.teamDirectMessage.count(),1);
 assert.equal(await db.notification.count({where:{userId:outsider.id}}),0,"An outsider mention must not disclose a private conversation");
 const notice=await db.notification.findFirstOrThrow({where:{dedupeKey:{startsWith:"direct:"}}});assert.equal(notice.userId,bob.id);assert.equal(notice.body,"Abra o chat para ler a mensagem.");assert.ok(!notice.body.includes(direct.content));
 assert.equal((await(await get()).json()).messages.length,1,"Group history excludes all private messages");
 current=bob;
 let response=await get(`?peerId=${ana.id}`);assert.equal(response.status,200);assert.equal((await response.json()).messages[0].content,direct.content,"Recipient reads the same conversation");
 const directory=await(await get("?directory=1")).json();assert.equal(directory.groupUnread,1);assert.equal(directory.users.find((u:any)=>u.id===ana.id).unread,1);assert.ok(!JSON.stringify(directory).includes(direct.content));assert.ok(!JSON.stringify(directory).includes("@example.invalid"));
 assert.equal((await(await get("?summary=1")).json()).unread,2);
 const readAt=new Date().toISOString();assert.equal((await post({action:"presence",peerId:ana.id,readAt})).status,200);
 assert.equal((await(await get("?summary=1")).json()).unread,1,"Reading a DM must not mark the group as read");
 await post({action:"presence",peerId:ana.id,readAt:"2000-01-01T00:00:00.000Z"});assert.equal((await(await get("?summary=1")).json()).unread,1,"Old requests cannot move the read watermark backwards");
 assert.equal((await post({action:"presence",peerId:ana.id,readAt:"2099-01-01T00:00:00Z"})).status,400);
 const reply=await post({peerId:ana.id,content:"Resposta privada",requestId:randomUUID()});assert.equal(reply.status,201);
 current=outsider;
 assert.equal((await(await get(`?peerId=${ana.id}`)).json()).messages.length,0,"Even an administrator cannot read another pair");
 assert.equal((await(await get(`?peerId=${bob.id}`)).json()).messages.length,0);
 assert.equal((await get(`?peerId=${ana.id}&before=${message.id}`)).status,404,"A cursor from another conversation cannot expose content");
 assert.equal((await get(`?after=${message.id}`)).status,404,"Private cursors are not valid in the group");
 assert.equal((await post({...direct,peerId:ana.id})).status,400,"Another author cannot reuse a private request id");
 current=ana;
 assert.equal((await post({...direct,peerId:""})).status,400,"An idempotency key cannot cross from private to group");
 assert.equal((await post({...group,peerId:bob.id})).status,400,"An idempotency key cannot cross from group to private");
 assert.equal((await post({peerId:ana.id,content:"Self",requestId:randomUUID()})).status,400);
 assert.equal((await post({peerId:"does-not-exist",content:"Unknown",requestId:randomUUID()})).status,400);
 assert.equal((await post({peerId:bob.id,content:"x".repeat(4001),requestId:randomUUID()})).status,400);
 const commonDate=new Date("2020-01-01T12:00:00Z");
 await db.teamDirectMessage.createMany({data:Array.from({length:65},(_,index)=>({id:`page-${String(index).padStart(3,"0")}`,requestId:randomUUID(),authorId:ana.id,recipientId:bob.id,content:`Older private message ${index}`,createdAt:commonDate}))});
 let page=await(await get(`?peerId=${bob.id}`)).json();assert.equal(page.messages.length,60);assert.equal(page.more,true);
 const firstIds=new Set(page.messages.map((m:any)=>m.id));let older=await(await get(`?peerId=${bob.id}&before=${page.messages[0].id}`)).json();assert.equal(older.messages.length,7);assert.ok(older.messages.every((m:any)=>!firstIds.has(m.id)),"Tied timestamps paginate without duplicates or skipped messages");
 const latest=page.messages[page.messages.length-1].id;assert.equal((await(await get(`?peerId=${bob.id}&after=${latest}`)).json()).messages.length,0);
 const originalError=console.error,logs:string[]=[];console.error=(...args)=>logs.push(args.join(" "));
 try {const bad=await route.POST(new Request("https://test.invalid/api/team-chat",{method:"POST",body:'{"content":"private-do-not-log',headers:{"Content-Type":"application/json"}}));assert.equal(bad.status,400);assert.ok(!logs.join().includes("private-do-not-log"));}finally{console.error=originalError;}
 current=null;assert.equal((await get()).status,401);assert.equal((await post(direct)).status,401);
 await db.teamDirectMessage.deleteMany();await db.teamDirectRead.deleteMany();await db.teamMessage.deleteMany();await db.teamPresence.deleteMany();await db.user.deleteMany();
 console.log(JSON.stringify({passed:true,cases:["group/DM separation including admin outsider","recipient and sender access","foreign cursor refusal","concurrent send and notification idempotency","cross-channel replay rejection","private notification body and mention isolation","channel unread counts and monotonic read watermarks","pagination with equal timestamps","input/auth validation and private log redaction"]}));
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());

