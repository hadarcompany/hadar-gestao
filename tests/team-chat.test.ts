import test from "node:test";
import assert from "node:assert/strict";
import { chatMentionMembers, chatMentionIds, chatNotificationHref } from "../lib/team-chat";
test("bare-name mentions remain compatible and full handles target one colleague", () => {
  const users=[{id:"one",name:"Luiz Junior"},{id:"two",name:"Luiz Carlos"},{id:"three",name:"Daniela Máximo"}];
  assert.deepEqual(chatMentionIds("@Luiz",users),[]);
  assert.deepEqual(chatMentionIds("Olá @LuizJunior e @DanielaMaximo",users),["one","three"]);
  assert.deepEqual(chatMentionIds("mail@LuizJunior.com @Daniela",users),["three"]);
});
test("identical names have distinct stable handles", () => {
  const users=[{id:"first",name:"Ana Silva"},{id:"second",name:"Ana Silva"}];
  const members=chatMentionMembers(users);assert.notEqual(members[0].mentionHandle,members[1].mentionHandle);
  assert.deepEqual(chatMentionIds('@'+members[1].mentionHandle,users),["second"]);
});
test("chat notifications only build internal participant links", () => {
  assert.equal(chatNotificationHref('direct:msg-1:person-2'),'/chat-equipe?peerId=person-2');
  assert.equal(chatNotificationHref('team:msg:person'),'/chat-equipe');
  assert.equal(chatNotificationHref('direct:msg:https://evil.invalid'),null);
  assert.equal(chatNotificationHref('payment:test'),null);
});
