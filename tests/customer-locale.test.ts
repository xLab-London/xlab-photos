import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLocale,resolveLocale,cookieLocale,localizedPath,passwordEmailLocale} from '../lib/locale';
import {passwordMail,invitationMail} from '../lib/mail-copy';
import {translate} from '../lib/i18n';

test('only supported languages are selected, with explicit choice before the saved preference',()=>{
  assert.equal(resolveLocale('tr','en'),'tr');assert.equal(resolveLocale(undefined,'tr'),'tr');
  for(const invalid of ['de','TR','en-US','../../tr',['tr'],null,{}]) assert.equal(parseLocale(invalid),undefined);
  assert.equal(resolveLocale('de','de'),'en');
  assert.equal(cookieLocale('other=x; xlab-locale=tr; auth=secret'),'tr');
  assert.equal(cookieLocale('xlab-locale=%ZZ'),undefined);
});
test('language links retain native activation tokens and safe next paths without allowing an external destination',()=>{
  const link=localizedPath('/reset-password?token=synthetic-token&next=%2Fphotos','tr');
  const parsed=new URL(link,'https://example.test');
  assert.equal(parsed.searchParams.get('token'),'synthetic-token');assert.equal(parsed.searchParams.get('next'),'/photos');
  assert.equal(parsed.searchParams.get('lang'),'tr');
  assert.throws(()=>localizedPath('//outside.test/','en'),/internal/);
});
test('password email and its callback use the selected language even in another browser',()=>{
  for(const locale of ['en','tr'] as const){
    const url=new URL('https://photos.example.test/api/auth/reset-password/synthetic-token');
    url.searchParams.set('callbackURL',`https://photos.example.test/reset-password?lang=${locale}`);
    assert.equal(passwordEmailLocale(url.href,new Headers({cookie:`xlab-locale=${locale==='tr'?'en':'tr'}`})),locale);
    const mail=passwordMail(locale,url.href);
    assert.ok(mail.text.includes(url.href));
    assert.match(mail.subject,locale==='en'?/set your password/:/parola belirleme/);
  }
  assert.equal(passwordEmailLocale('https://photos.example.test/api/auth/reset-password/token',new Headers({cookie:'xlab-locale=tr'})),'tr');
  assert.equal(passwordEmailLocale('https://photos.example.test/api/auth/reset-password/token?callbackURL=https://outside.test/?lang=tr'),'en');
});
test('public authentication, invitations and empty albums have both language copies',()=>{
  assert.equal(translate('en','No albums yet'),'No albums yet');assert.equal(translate('tr','No albums yet'),'Henüz albüm yok');
  assert.equal(translate('en','No albums assigned to you'),'No albums assigned to you');
  assert.match(invitationMail('tr','https://example.test/login?lang=tr').text,/Mevcut hesabınızla/);
  assert.match(invitationMail('en','https://example.test/login?lang=en').text,/existing account/);
  for(const text of ['Continue to sign in','Sign-in failed. Check your email and password.','This password link is invalid or expired. Request a new link.']) assert.notEqual(translate('tr',text),text);
});
