import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { safeStoragePath,signLocal,verifyLocal } from '../lib/storage/provider'
import {sealArchive,openArchive,type LegacyArchive} from '../lib/migration/archive'
process.env.BETTER_AUTH_SECRET=randomBytes(32).toString('hex')
process.env.MIGRATION_ARCHIVE_KEY=randomBytes(32).toString('hex')
test('local links reject traversal, tampering, wrong method and expired claims',()=>{
 for(const key of ['../private','a/../b','/etc/passwd','a\\b','a//b','a/./b'])assert.throws(()=>safeStoragePath(key))
 const token=signLocal({key:'workspace/originals/test.jpg',method:'GET'})
 assert.equal(verifyLocal(token,'GET').key,'workspace/originals/test.jpg')
 assert.throws(()=>verifyLocal(token,'PUT'));assert.throws(()=>verifyLocal(`${token}x`,'GET'));assert.throws(()=>verifyLocal(signLocal({key:'a.jpg',method:'GET'},-1),'GET'))
})
test('migration archives authenticate their contents and require the original encryption key',()=>{
 const source:LegacyArchive={format:1,exportedAt:'test',source:'test',tables:{},users:[],objects:[]};const sealed=sealArchive(source)
 assert.deepEqual(openArchive(sealed),source);const corrupt=Buffer.from(sealed);corrupt[35]^=1;assert.throws(()=>openArchive(corrupt))
 process.env.MIGRATION_ARCHIVE_KEY=randomBytes(32).toString('hex');assert.throws(()=>openArchive(sealed))
})
