// Verifies server/s3.mjs signing against AWS's published Signature V4 examples (S3 docs). No network needed.
import assert from 'node:assert/strict'
import { signRequest, presignUrl } from './s3.mjs'

const creds = { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1' }
const now = new Date('2013-05-24T00:00:00Z')
const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
const sigOf = (h) => /Signature=([0-9a-f]+)$/.exec(h.authorization)[1]
let n = 0
const check = (name, actual, expected) => { assert.equal(actual, expected, name); n++; console.log('ok  ', name) }

check('GET object with Range header',
  sigOf(signRequest({ method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), headers: { Range: 'bytes=0-9' }, payloadHash: EMPTY, creds, now })),
  'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41')

check('PUT object (key with $, extra signed headers, body hash)',
  sigOf(signRequest({ method: 'PUT', url: new URL('https://examplebucket.s3.amazonaws.com/test%24file.text'),
    headers: { Date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' },
    payloadHash: '44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072', creds, now })),
  '98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd')

check('GET bucket lifecycle (empty query value)',
  sigOf(signRequest({ method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/?lifecycle'), payloadHash: EMPTY, creds, now })),
  'fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543')

check('GET bucket list (sorted query params)',
  sigOf(signRequest({ method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J'), payloadHash: EMPTY, creds, now })),
  '34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7')

const pre = new URL(presignUrl({ url: 'https://examplebucket.s3.amazonaws.com/test.txt', creds, expiresSec: 86400, now }))
check('Presigned GET URL', pre.searchParams.get('X-Amz-Signature'), 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404')

console.log(`\n${n}/5 AWS signature vectors passed`)
