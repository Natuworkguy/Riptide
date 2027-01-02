const assert=require('node:assert/strict'),zlib=require('node:zlib'),H=require('../static/heightmap.js');
const sig=Buffer.from([137,80,78,71,13,10,26,10]);
const chunk=(tag,data)=>{const h=Buffer.alloc(8),b=Buffer.from(tag);h.writeUInt32BE(data.length);b.copy(h,4);const c=Buffer.alloc(4);c.writeUInt32BE(H.crc(Buffer.concat([b,data])));return Buffer.concat([h,data,c]);};
const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c};
function fixture(w,h,values,meta=true,extra=false){const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=16;header[9]=0;const raw=Buffer.alloc(h*(1+w*2)),prev=Buffer.alloc(w*2);
 for(let y=0;y<h;y++){const f=y%5,base=y*(1+w*2),current=Buffer.alloc(w*2);for(let x=0;x<w;x++)current.writeUInt16BE(values[y*w+x],x*2);raw[base]=f;
 for(let i=0;i<w*2;i++){const a=i>=2?current[i-2]:0,b=prev[i],c=i>=2?prev[i-2]:0,p=f===0?0:f===1?a:f===2?b:f===3?(a+b)>>1:paeth(a,b,c);raw[base+1+i]=(current[i]-p)&255;}current.copy(prev);}
 const data=zlib.deflateSync(extra?Buffer.concat([raw,Buffer.from([1,2,3])]):raw),split=Math.floor(data.length/2),chunks=[sig,chunk('IHDR',header)];if(meta)chunks.push(chunk('tEXt',Buffer.from('Comment\0Heights from 2000.00 m (black) to 2340.00 m (white), 1600 m across')));chunks.push(chunk('IDAT',data.subarray(0,split)),chunk('IDAT',data.subarray(split)),chunk('IEND',Buffer.alloc(0)));return Buffer.concat(chunks);}
(async()=>{
 const w=7,h=10,values=Uint16Array.from({length:w*h},(_,i)=>(i*911+37)%65536);const bytes=fixture(w,h,values),decoded=await H.decode(bytes);
 assert.equal(decoded.width,w);assert.equal(decoded.height,h);assert.deepEqual(decoded.values,values);assert.deepEqual(decoded.metadata,{low:2000,high:2340,across:1600});assert.equal(H.sample(decoded,0,0),values[0]/65535);assert.equal(H.sample(decoded,1,1),values.at(-1)/65535);
 assert(Math.abs(H.sample(decoded,.5/(w-1),0)-(values[0]+values[1])/2/65535)<1e-12);
 const bad=Buffer.from(bytes);bad[bad.length-17]^=1;await assert.rejects(()=>H.decode(bad));await assert.rejects(()=>H.decode(fixture(w,h,values,false,true)),/exceeds/);
 const unsupported=Buffer.from(bytes);unsupported[24]=8;assert.equal(await H.decode(unsupported),null);
 console.log('Height map 16-bit: all five exact PNG row filters, multiple IDAT, physical metadata, sampling, corruption and expansion bounds verified');
})().catch(e=>{console.error(e);process.exit(1)});
