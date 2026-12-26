'use strict'
// Patches pdf.js worker source on the fly to prevent OOM crashes on WPS/PowerPoint-exported PDFs
// that embed tiny 2x2 base images paired with gigantic 1-bit SMask/Mask streams (e.g. 71020x6284,
// ~1.7 GB RGBA each / >20 GB total across a 1.9 MB PDF).

const MAX_MASKED_DIM=4096
const MAX_MASKED_PIXELS=16777216 // 16M pixels (~64 MB RGBA max per masked image)

const MIN_DRAW_TARGET='get drawWidth(){return Math.max(this.width,this.smask?.width||0,this.mask?.width||0)}get drawHeight(){return Math.max(this.height,this.smask?.height||0,this.mask?.height||0)}'
const MIN_DRAW_REPLACEMENT=`_flCapDims(){const w=Math.max(this.width,this.smask?.width||0,this.mask?.width||0),h=Math.max(this.height,this.smask?.height||0,this.mask?.height||0);if((this.smask||this.mask)&&(w>${MAX_MASKED_DIM}||h>${MAX_MASKED_DIM}||w*h>${MAX_MASKED_PIXELS})){const s=Math.min(${MAX_MASKED_DIM}/w,${MAX_MASKED_DIM}/h,Math.sqrt(${MAX_MASKED_PIXELS}/(w*h)));return[Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s))]}return[w,h]}get drawWidth(){return this._flCapDims()[0]}get drawHeight(){return this._flCapDims()[1]}`

const MIN_GRAY_TARGET='u=await this.getImageBytes(f*h,{internal:!0}),m=this.getComponents(u),p=t??l,d=a??f,g=p!==l||d!==f,b=void 0===s?d:Math.min(d,s);'
const MIN_GRAY_REPLACEMENT='u=await this.getImageBytes(f*h,{internal:!0}),p=t??l,d=a??f,g=p!==l||d!==f,b=void 0===s?d:Math.min(d,s);if(1===c&&g){const _yr=f/d,_xr=l/p,_inv=(this.needsDecode?1:0)^(n?1:0),_syS=Math.max(1,Math.ceil(_yr/4)),_sxS=Math.max(1,Math.ceil(_xr/4));let _di=r;for(let _r=0;_r<b;_r++){const _y0=Math.floor(_r*_yr),_y1=Math.min(f,Math.max(_y0+1,Math.floor((_r+1)*_yr)));for(let _c=0;_c<p;_c++){const _x0=Math.floor(_c*_xr),_x1=Math.min(l,Math.max(_x0+1,Math.floor((_c+1)*_xr)));let _sum=0,_cnt=0;for(let _sy=_y0;_sy<_y1;_sy+=_syS){const _rb=_sy*h;for(let _sx=_x0;_sx<_x1;_sx+=_sxS){const _bi=_rb+(_sx>>3);_sum+=((_bi<u.length?(u[_bi]>>(7-(_sx&7)))&1:0)^_inv);_cnt++}}e[_di]=_cnt?Math.round(_sum*255/_cnt):0;_di+=i}}return}const m=this.getComponents(u);'

const FULL_DRAW_TARGET=`  get drawWidth() {
    return Math.max(this.width, this.smask?.width || 0, this.mask?.width || 0);
  }
  get drawHeight() {
    return Math.max(this.height, this.smask?.height || 0, this.mask?.height || 0);
  }`
const FULL_DRAW_REPLACEMENT=`  _flCapDims() {
    const w = Math.max(this.width, this.smask?.width || 0, this.mask?.width || 0);
    const h = Math.max(this.height, this.smask?.height || 0, this.mask?.height || 0);
    if ((this.smask || this.mask) && (w > ${MAX_MASKED_DIM} || h > ${MAX_MASKED_DIM} || w * h > ${MAX_MASKED_PIXELS})) {
      const s = Math.min(${MAX_MASKED_DIM} / w, ${MAX_MASKED_DIM} / h, Math.sqrt(${MAX_MASKED_PIXELS} / (w * h)));
      return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
    }
    return [w, h];
  }
  get drawWidth() {
    return this._flCapDims()[0];
  }
  get drawHeight() {
    return this._flCapDims()[1];
  }`

const FULL_GRAY_TARGET=`    const imgArray = await this.getImageBytes(srcHeight * rowBytes, {
      internal: true
    });
    const comps = this.getComponents(imgArray);
    const resolvedDestWidth = destWidth ?? srcWidth;
    const resolvedDestHeight = destHeight ?? srcHeight;
    const needsResampling = resolvedDestWidth !== srcWidth || resolvedDestHeight !== srcHeight;
    const rows = maxRows === undefined ? resolvedDestHeight : Math.min(resolvedDestHeight, maxRows);`
const FULL_GRAY_REPLACEMENT=`    const imgArray = await this.getImageBytes(srcHeight * rowBytes, {
      internal: true
    });
    const resolvedDestWidth = destWidth ?? srcWidth;
    const resolvedDestHeight = destHeight ?? srcHeight;
    const needsResampling = resolvedDestWidth !== srcWidth || resolvedDestHeight !== srcHeight;
    const rows = maxRows === undefined ? resolvedDestHeight : Math.min(resolvedDestHeight, maxRows);
    if (bpc === 1 && needsResampling) {
      const yRatio = srcHeight / resolvedDestHeight;
      const xRatio = srcWidth / resolvedDestWidth;
      const inv = (this.needsDecode ? 1 : 0) ^ (invertOutput ? 1 : 0);
      const syStep = Math.max(1, Math.ceil(yRatio / 4));
      const sxStep = Math.max(1, Math.ceil(xRatio / 4));
      let destIndex = offset;
      for (let row = 0; row < rows; row++) {
        const y0 = Math.floor(row * yRatio);
        const y1 = Math.min(srcHeight, Math.max(y0 + 1, Math.floor((row + 1) * yRatio)));
        for (let col = 0; col < resolvedDestWidth; col++) {
          const x0 = Math.floor(col * xRatio);
          const x1 = Math.min(srcWidth, Math.max(x0 + 1, Math.floor((col + 1) * xRatio)));
          let sum = 0, cnt = 0;
          for (let sy = y0; sy < y1; sy += syStep) {
            const rb = sy * rowBytes;
            for (let sx = x0; sx < x1; sx += sxStep) {
              const bi = rb + (sx >> 3);
              const bit = bi < imgArray.length ? (imgArray[bi] >> (7 - (sx & 7))) & 1 : 0;
              sum += bit ^ inv;
              cnt++;
            }
          }
          buffer[destIndex] = cnt ? Math.round(sum * 255 / cnt) : 0;
          destIndex += stride;
        }
      }
      return;
    }
    const comps = this.getComponents(imgArray);`

function patchPdfWorkerSource(src) {
  let code=String(src||'')
  let drawPatched=false, grayPatched=false

  if(code.includes(MIN_DRAW_TARGET)) {
    code=code.replace(MIN_DRAW_TARGET,MIN_DRAW_REPLACEMENT)
    drawPatched=true
  } else if(code.includes(FULL_DRAW_TARGET)) {
    code=code.replace(FULL_DRAW_TARGET,FULL_DRAW_REPLACEMENT)
    drawPatched=true
  }

  if(code.includes(MIN_GRAY_TARGET)) {
    code=code.replace(MIN_GRAY_TARGET,MIN_GRAY_REPLACEMENT)
    grayPatched=true
  } else if(code.includes(FULL_GRAY_TARGET)) {
    code=code.replace(FULL_GRAY_TARGET,FULL_GRAY_REPLACEMENT)
    grayPatched=true
  }

  return {code,patched:drawPatched&&grayPatched,drawPatched,grayPatched}
}

module.exports={patchPdfWorkerSource,MAX_MASKED_DIM,MAX_MASKED_PIXELS}
