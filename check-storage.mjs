import {validate,enforce,defaults} from './worker/limits.ts'
import assert from 'node:assert/strict'
validate(defaults)
assert.throws(()=>validate([1,1,1,1,1,1,1]))
assert.throws(()=>validate([1,2,3,4,5,6,101]))
for(const [kind,start] of [['text',100],['video',95],['voice',98],['photo',98]]){
 enforce(start-1,defaults,kind,12,100)
 assert.throws(()=>enforce(start,defaults,kind,12,100),{code:507})
}
assert.throws(()=>enforce(10,defaults,'text',101,100),{code:507})
console.log('Personal storage boundaries passed')
