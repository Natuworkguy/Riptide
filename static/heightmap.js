// Decode original 16-bit grayscale PNG elevations without converting them
// through an 8-bit canvas. Bounded streaming inflation, standard PNG row
// filters, exact big-endian samples and optional Riptide export metadata.
const HeightMap16=(()=>{
  const SIGN=[137,80,78,71,13,10,26,10],MAX_SIDE=4097,MAX_BYTES=64*1024*1024;
  const crcT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
  const crc=bytes=>{let c=0xffffffff;for(const b of bytes)c=crcT[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
  function metadata(bytes){const text=new TextDecoder('latin1').decode(bytes);const m=text.match(/^Comment\0Heights from (-?[\d.]+) m \(black\) to (-?[\d.]+) m \(white\), ([\d.]+) m across$/);if(!m)return null;const [low,high,across]=m.slice(1).map(Number);return [low,high,across].every(Number.isFinite)&&low<=high&&across>=20&&across<=12000?{low,high,across}:null;}
  async function decode(input){
    const a=input instanceof Uint8Array?input:new Uint8Array(input);
    if(a.length<33||!SIGN.every((v,i)=>a[i]===v))return null;
    const d=new DataView(a.buffer,a.byteOffset,a.byteLength),first=d.getUint32(8),tag=String.fromCharCode(...a.subarray(12,16));
    if(first!==13||tag!=='IHDR')throw Error('Invalid PNG header');
    const width=d.getUint32(16),height=d.getUint32(20),depth=a[24],color=a[25],compression=a[26],filter=a[27],interlace=a[28];
    // Ordinary photos, color PNGs and 8-bit maps use the existing importer.
    if(depth!==16||color!==0||interlace!==0)return null;
    if(!width||!height||width>MAX_SIDE||height>MAX_SIDE||a.length>MAX_BYTES||compression!==0||filter!==0)throw Error('Unsupported or oversized 16-bit height map');
    if(crc(a.subarray(12,29))!==d.getUint32(29))throw Error('Corrupt PNG header');
    let at=33,ended=false,meta=null,idat=[];
    while(at+12<=a.length){const n=d.getUint32(at),end=at+12+n;if(end>a.length)throw Error('Truncated PNG chunk');const kind=String.fromCharCode(...a.subarray(at+4,at+8)),body=a.subarray(at+8,at+8+n);
      if(crc(a.subarray(at+4,at+8+n))!==d.getUint32(at+8+n))throw Error('Corrupt PNG chunk');
      if(kind==='IDAT')idat.push(body);else if(kind==='tEXt')meta=metadata(body)||meta;else if(kind==='IEND'){ended=true;break;}
      else if(kind[0]===kind[0].toUpperCase()&&kind!=='PLTE')throw Error('Unsupported critical PNG chunk');at=end;
    }
    if(!ended||!idat.length)throw Error('Missing PNG elevation data');
    const stream=new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate')),reader=stream.getReader();
    const values=new Uint16Array(width*height),row=new Uint8Array(1+2*width),previous=new Uint8Array(2*width);let fill=0,y=0;
    try{
      while(true){const {done,value}=await reader.read();if(done)break;let offset=0;
        while(offset<value.length){if(y>=height)throw Error('PNG elevation data exceeds its advertised dimensions');
          const count=Math.min(row.length-fill,value.length-offset);row.set(value.subarray(offset,offset+count),fill);fill+=count;offset+=count;
          if(fill!==row.length)continue;const f=row[0];if(f>4)throw Error('Invalid PNG row filter');
          for(let i=0;i<previous.length;i++){const left=i>=2?row[i-1]:0,up=previous[i],ul=i>=2?previous[i-2]:0;const pred=f===0?0:f===1?left:f===2?up:f===3?(left+up)>>1:paeth(left,up,ul);row[i+1]=(row[i+1]+pred)&255;}
          for(let x=0;x<width;x++)values[y*width+x]=(row[1+2*x]<<8)|row[2+2*x];previous.set(row.subarray(1));y++;fill=0;
        }
      }
      if(y!==height||fill!==0)throw Error('Truncated PNG elevation rows');
    }catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
    return {width,height,values,metadata:meta};
  }
  function sample(map,u,v){const {width:w,height:h,values:a}=map,x=Math.max(0,Math.min(1,u))*(w-1),y=Math.max(0,Math.min(1,v))*(h-1),i=Math.floor(x),j=Math.floor(y),k=Math.min(w-1,i+1),l=Math.min(h-1,j+1),fx=x-i,fy=y-j;
    return ((a[j*w+i]*(1-fx)+a[j*w+k]*fx)*(1-fy)+(a[l*w+i]*(1-fx)+a[l*w+k]*fx)*fy)/65535;
  }
  return {decode,sample,crc};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=HeightMap16;
