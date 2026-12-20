// SPDX-License-Identifier: GPL-3.0-only
// Cleveland Museum of Art, CC0. Accession and detail numbers in web/README.md.
// Only decode the selected scroll. The movie waits for the same source.
const studioScrolls={
  hills:{files:['mi-youren-1933.220.jpg']},
  sail:{files:['scrolls/1968.213.webp']},
  koi:{files:['bada-1953.247.jpg']},
  bamboo:{files:['scrolls/2023.161.webp']},
  lanterns:{files:[8,9,10,11,12].map(i=>'scrolls/1961.206-'+i+'.webp')},
  cursive:{files:[9,10,11].map(i=>'scrolls/2025.192-'+i+'.webp')}
};
function loadStudioScroll(name){
  const scroll=studioScrolls[name];
  if(!scroll)return;
  return scroll.ready??=Promise.all(scroll.files.map(async file=>{
    const image=new Image();
    image.src='/media/'+file;
    await image.decode();
    return image;
  })).then(images=>{scroll.images=images;},()=>{scroll.ready=null;});
}

// Use one coordinate system for the live stage and the movie. A scene owns
// its plates, masks and any simulation buffers only while it is on screen.
function createStudioPaintings(ctx,width,height){
  const w=360*width/height;
  const {sin,cos,PI}=Math,tau=2*PI;
  const clamp=v=>Math.max(0,Math.min(1,v));
  const random=i=>Math.abs(sin(i*132.71+17.37)*43758.55)%1;
  function surface(x,y){
    const c=document.createElement('canvas');
    c.width=Math.round(x);c.height=Math.round(y);
    return c;
  }
  function crop(image,x,y,sx,sy,dx=sx,dy=sy){
    const c=surface(dx,dy);
    c.getContext('2d').drawImage(image,x,y,sx,sy,0,0,c.width,c.height);
    return c;
  }
  // Separate pigment from paper once, at scene selection.
  function develop(c,process){
    const pen=c.getContext('2d'),frame=pen.getImageData(0,0,c.width,c.height);
    const p=frame.data;
    for(let y=0,i=0;y<c.height;y++){
      for(let x=0;x<c.width;x++,i+=4)process(p,i,x,y,p[i+1]);
    }
    pen.putImageData(frame,0,0);
    return c;
  }
  function solid(color){
    ctx.fillStyle=color;ctx.fillRect(0,0,w,360);
  }
  function disc(x,y,r,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
  }

  // The small boat is already in Mi Youren's painting. Set the waterline
  // just above it and print the boat separately onto the moving reflection.
  function moonrise([image]){
    const shore=244,mx=w*.68;
    const span=Math.min(1310,482*w/shore);
    // Three separate depths from the same silk. The moon can now rise
    // behind a ridge while the foreground bank passes in front of the mist.
    const sky=develop(crop(image,1510,24,1750,451),(p,i,x,y,g)=>{
      const v=clamp((g-65)*.0125),air=v*v*(.44+.54*y/451);
      p[i]=3+air*125;p[i+1]=19+air*188;p[i+2]=23+air*151;
    });
    const bank=develop(crop(sky,0,0,1750,451),(p,i,x,y,g)=>{
      p[i+3]=255*clamp((y-246)/91)*clamp((112-g)/54);
    });
    const moon=develop(crop(image,2720,41,182,182),(p,i,x,y,g)=>{
      const light=(g-115)*1.45;
      p[i]=254+light;p[i+1]=216+light;p[i+2]=141+light;
      p[i+3]=255*clamp(90-Math.hypot(x-91,y-91));
    });
    // Extract the dry marks at the top edge to interrupt the moonlight.
    const summits=develop(crop(image,1510,24,1750,451),(p,i,x,y,g)=>{
      p[i]=8;p[i+1]=28;p[i+2]=29;
      p[i+3]=255*clamp((y-111)/34)*clamp((95-g)/23);
    });
    const mist=develop(crop(image,2057,251,980,154),(p,i,x,y,g)=>{
      p[i]=198;p[i+1]=223;p[i+2]=193;
      p[i+3]=255*clamp((g-94)/53)*sin(PI*y/154)**2*sin(PI*x/980);
    });
    const boat=develop(crop(image,719+1935,24+477,82,31),(p,i,x,y,g)=>{
      p[i]=233;p[i+1]=175;p[i+2]=96;p[i+3]=255*clamp((108-g)/15);
    });
    const boatMask=boat.getContext('2d');
    boatMask.globalCompositeOperation='destination-in';
    boatMask.fill(new Path2D('M5 22L7 15L11 9L16 19L24 21L26 15L55 13L70 8Q55 23 15 26Z'));
    return (t,flow,level,bands,hits,{beat,bass,mid,air,pitch,travel})=>{
      const from=(1750-span)*(.68+.316*cos(travel*.33+t*.072));
      const foreground=(1750-span)*(.56+.428*cos(travel*.39+t*.1));
      const height=69+21*cos(travel*.51)-28*bass-10*(pitch-.5);
      const r=38+7*bass;
      ctx.drawImage(sky,from,0,span,451,0,0,w,shore);
      ctx.drawImage(moon,mx-r,height-r,2*r,2*r);
      ctx.globalAlpha=.93;ctx.drawImage(summits,from,0,span,451,0,0,w,shore);
      for(let j=0;j<3;j++){
        const drift=travel*(.3+j*.092)+.16*t;
        ctx.globalAlpha=.4+.32*air;
        const rise=mid*(8+6*j);
        ctx.drawImage(mist,w*(.16*sin(drift+3*j)-.31+.24*j),86+34*j+12*sin(drift)-rise,w*.97,57+rise+38*bands[6+j*11]);
      }
      ctx.globalAlpha=1;ctx.drawImage(bank,foreground,0,span,451,0,0,w,shore);
      // Staggered takeoff down the flock, with high notes lifting the
      // formation and a delayed downstroke on each successive wing.
      const cycle=(t*13+travel*46+w*.65)%(w+224);
      for(let j=0;j<7;j++){
        let lift=0;
        for(const hit of hits){
          const age=t-hit.time-j*.041;
          if(age>0)lift+=Math.exp(-age*3.7)*sin(age*5)*hit.pitch*hit.power;
        }
        const x=cycle-45-j*(19-5*air);
        const y=94-40*lift-30*pitch+12*sin(travel*1.3+.35*j)+[0,7,13,-9,-2,21,28][j];
        const flap=sin(t*5+travel*7+j*17)+lift;
        ctx.save();ctx.translate(x,y);ctx.scale(.9+.49*random(j),1.03);
        ctx.fillStyle='#081c1b';ctx.beginPath();ctx.moveTo(-5,1);
        ctx.lineTo(-2,-.5);ctx.quadraticCurveTo(-6,-6*flap,-11,-6*flap+1);
        ctx.quadraticCurveTo(-5,-8*flap,0,-1);ctx.lineTo(5,0);ctx.lineTo(1,.65);
        ctx.quadraticCurveTo(5,-5*flap,10,-4*flap+1);
        ctx.quadraticCurveTo(6,-4*flap,0,1.5);ctx.fill();ctx.restore();
      }
      const bx=w*(.4+.298*sin(travel*.42+t*.095)),by=290+3*sin(3*t)-7*beat;
      const deep=360-shore;
      ctx.fillStyle='#071f22';ctx.fillRect(0,shore,w,deep);
      for(let i=0;i<deep;i++){
        const v=i/deep,phase=Math.log(1+v*4)*29;
        const swell=sin(2.4*phase-t*1.76)+.52*cos(5*phase+t*2)+.23*sin(13*phase+3*t);
        const echo=sin(phase*1.2-travel*14)*beat;
        const chop=(2+v*11)*(1+level)*(swell+.72*echo);
        const y=clamp(1-v*.78+(swell+.87*echo)*v*.094);
        ctx.globalAlpha=.82-.63*v;
        ctx.drawImage(sky,from,445*y,span,5,chop-74,shore+i,w+148,1.1);
        // Broken light, interrupted where a note's wave front passes.
        const glint=sin(phase*2.3+2*t)+cos(phase*9.8-t*1.5);
        const energy=bands[4+i%48]+.63*beat;
        if(glint<.25-energy)continue;
        ctx.globalAlpha=clamp((glint+energy)*.52)*(1-v*.67);
        ctx.fillStyle='#fcc77a';
        const len=(5+random(i)*42)*(1+energy);
        ctx.fillRect(mx+chop*2.5+(random(i+87)-.5)*(39+v*96)-len/2,shore+i,len,.35+v*.8);
      }
      ctx.globalAlpha=1;
      for(const hit of hits){
        const age=(t-hit.time)/2.4;
        const x=w*(.08+hit.pitch*.84);
        ctx.globalAlpha=(1-age)**2*(.6+hit.power*.4);
        ctx.strokeStyle='#fdd490';ctx.lineWidth=1.45-age;
        for(let i=0;i<4;i++){
          const r=Math.sqrt(age)*(122+hit.power*165)-i*14;
          if(r<=0)continue;
          const y=265+random(hit.time+hit.track)*68;
          ctx.beginPath();
          ctx.ellipse(x,y,r,r*.114,0,.12+i*.1,2.96);
          ctx.stroke();ctx.beginPath();ctx.ellipse(x,y,r,r*.114,0,3.41,5.24+i*.23);
          ctx.stroke();
        }
      }
      ctx.globalAlpha=1;
      ctx.save();ctx.translate(bx,by);ctx.rotate(-.09*beat+.04*sin(3*t));ctx.scale(1.3,1.3);
      ctx.drawImage(boat,-40,-21,82,31);ctx.restore();
      disc(bx-38,by-8,1.3+beat*2.3,'#ff8a37');
      for(let j=0;j<9;j++){
        ctx.fillStyle='#ef9a52ac';
        ctx.fillRect(bx-40+4*sin(j*3-t*2),by+3+1.8*j,3+sin(j+t)*2+level*6,.7);
      }
    };
  }

  // Xie Shichen's gorge. Advect the painted ripples down the bend. The
  // mask follows both banks, the bow and the three oars in the source.
  function gorge([image]){
    const W=image.width,H=image.height,plate=crop(image,0,0,W,H);
    const pen=plate.getContext('2d'),frame=pen.getImageData(0,0,W,H);
    const water=new Path2D('M0 0H327Q227 283 399 367L531 538L439 561L353 510Q304 590 448 657L512 643L604 700L754 733L815 695L730 607Q827 500 947 627L1230 824V914H503L321 799L301 709L190 689L161 534L264 501L0 390Z');
    pen.fillStyle='black';pen.fillRect(0,0,W,H);pen.fillStyle='white';pen.fill(water);
    pen.strokeStyle='black';
    for(let i=1;i<=12;i++){
      pen.globalAlpha=.18;pen.lineWidth=i*3;pen.stroke(water);
    }
    pen.globalAlpha=1;
    const mask=pen.getImageData(0,0,W,H).data;
    const paper=frame.data,src=new Uint32Array(W*H);
    // Two wicker cabins in red ochre. Use a separate printing block
    // for the warm pigment so the original hatching remains visible.
    pen.fillStyle='black';pen.fillRect(0,0,W,H);pen.fillStyle='white';
    pen.fill(new Path2D('M344 551Q350 508 391 524L429 538Q416 551 402 612Q361 589 344 551ZM450 635Q479 544 529 575Q505 603 487 655ZM593 680Q608 573 691 603Q724 607 736 637Q681 600 677 693L654 691L642 662L654 654L649 638L637 635L632 643L624 647L615 663L625 681Z'));
    const cabin=pen.getImageData(0,0,W,H).data;
    for(let i=0;i<W*H;i++){
      const k=i*4,v=clamp((paper[k+1]-48)/183);
      const red=cabin[k]/339,blue=1-red;
      paper[k]=6+v*(175*v+41+red*14);
      paper[k+1]=10+v*(69+blue*145);
      paper[k+2]=22+v*(23+blue*171);
    }
    // A rigid hull surrounded by a yielding fringe of foam. Sample the
    // boat and the moving water from the same plate, so there is no second
    // outline left at the original position when the prow pitches up.
    const hull=new Path2D('M346 551Q358 500 414 529L479 522L558 564L662 584L675 252L714 260L707 594L776 654L812 693Q765 747 570 697Q374 669 346 551Z');
    pen.fillStyle='#000';pen.fillRect(0,0,W,H);
    pen.strokeStyle=pen.fillStyle='#fff';pen.lineJoin='round';
    for(let j=10;j>0;j--){
      pen.lineWidth=j*16;pen.globalAlpha=.16;pen.stroke(hull);
    }
    pen.globalAlpha=1;pen.fill(hull);
    const weight=pen.getImageData(0,0,W,H).data;
    const hullPixels=[],riverPixels=[];
    const phaseAt=new Uint8Array(W*H),depth=new Uint8Array(W*H);
    const pixels=new Uint32Array(paper.buffer);
    src.set(pixels);
    for(let y=20;y<H-20;y++){
      for(let x=16;x<W-16;x++){
        const i=y*W+x;
        if(weight[i*4]){
          hullPixels.push(i);
          depth[i]=weight[i*4];
        }else if(mask[i*4]){
          riverPixels.push(i);
          depth[i]=mask[i*4];
        }
        phaseAt[i]=Math.round(.83*y+.55*x+14*sin(y*.034+x*.026)+6*sin(x*.043));
      }
    }
    const river=new Uint32Array(riverPixels),boat=new Uint32Array(hullPixels);
    const dx=new Float32Array(H),dy=new Float32Array(W);
    // The torrent descends from the upper left and curves along the bank.
    const across=new Float32Array(H),down=new Float32Array(H);
    for(let y=0;y<H;y++){
      const bend=clamp((y-265)/563)*PI/2;
      across[y]=sin(bend);down[y]=cos(bend);
    }
    const dye=new Uint8Array(256),current=new Float32Array(256);
    return (t,flow,level,bands,hits,{beat,bass,air,travel})=>{
      const phase=t*2+travel*5;
      // The bow climbs first. As the wave passes, the stern follows it
      // and the mast swings through the vertical in the opposite direction.
      let tilt=sin(phase)*.021,heave=cos(phase)*4;
      for(const hit of hits){
        const age=t-hit.time;
        const force=hit.power*Math.exp(-age*3.5);
        tilt+=sin(age*9.8)*force*.16;
        heave+=sin(age*8.4)*force*37;
      }
      tilt=.09*Math.tanh(tilt*11);heave=23*Math.tanh(heave/23);
      for(let y=0;y<H;y++)dx[y]=tilt*(y-624)-bass*13;
      for(let x=0;x<W;x++)dy[x]=heave-tilt*(x-564);
      for(let i=0;i<256;i++){
        const a=i*tau/256;
        current[i]=(sin(3*a-phase)+.43*sin(7*a-phase*1.73))*(2.2+6*level+4*beat);
        const light=clamp((sin(5*a-2*phase)+.54*sin(13*a-3*phase)-.48+beat)*.69);
        dye[i]=Math.round(light*15);
      }
      for(let j=0;j<river.length;j++){
        const i=river[j],k=phaseAt[i],d=depth[i];
        const shift=current[k]*d/255,y=i/W|0;
        const sample=src[i+Math.round(shift*across[y])+Math.round(shift*down[y])*W];
        pixels[i]=sample+(dye[k]*d>>8)*0x020202;
      }
      for(let j=0;j<boat.length;j++){
        const i=boat[j],x=i%W,y=i/W|0,f=depth[i]/255;
        const wash=current[phaseAt[i]]*(1-f)*mask[i*4]/255;
        const sx=Math.round(dx[y]*f+wash),sy=Math.round(dy[x]*f+wash);
        pixels[i]=src[i+sx+sy*W];
      }
      pen.putImageData(frame,0,0);
      const dh=Math.min(872,W*360/w)*(.925+.073*cos(travel*.53)),dw=dh*w/360;
      const left=(W-dw)*(.45+.24*sin(travel*.43)),top=Math.min(880-dh,565-dh*.5);
      ctx.translate(-left*360/dh,-top*360/dh);ctx.scale(360/dh,360/dh);
      ctx.drawImage(plate,0,0);
      // Spray flies away from the two ends of the boat at different angles.
      for(const hit of hits){
        const age=t-hit.time;
        if(age>.82)continue;
        const side=hit.pitch>.58?1:-1;
        const bow=side===1?790:360,root=side===1?693:583;
        const power=(.49+hit.power)*(.78+.53*air);
        ctx.globalAlpha=(1-age/.82)**1.7;
        for(let j=0;j<86;j++){
          const seed=hit.time+j;
          const x=bow+13*bass+side*(random(seed+66)*58+age*random(seed)*259);
          const y=root-dy[bow]+age*(454*age-power*(85+random(seed+131)*370));
          if(y>root+31)continue;
          const r=1+random(seed+109)**4*5;
          disc(x,y,r,'#fff6d9');
        }
      }
    };
  }

  // Lift the two fish from Bada's page as ink masks. The same paper shows
  // through the strokes wherever the fish swim. The smaller one faces left.
  function fish([image]){
    const page=crop(image,1050,12,1230,418);
    const pen=page.getContext('2d');
    function lift(x,y,b,h,outline){
      const detail=crop(page,x,y,b,h),ink=detail.getContext('2d');
      const shape=new Path2D(outline);
      ink.globalCompositeOperation='destination-in';
      ink.fill(shape);
      pen.save();pen.translate(x,y);pen.clip(shape);
      pen.drawImage(page,541,112,b,h,0,0,b,h);
      pen.restore();
      return develop(detail,(p,i,x,y,g)=>{
        p[i]=7;p[i+1]=24;p[i+2]=20;p[i+3]*=clamp((179-g)/96);
      });
    }
    const large=lift(597,275,166,77,'M0 53L21 26L15 0L50 21L107 12L166 36V63L98 77L50 55L0 55Z');
    const small=lift(492,320,101,49,'M0 37L41 20L101 0V21L46 49H10Z');
    const red=crop(large,0,0,166,77);
    const tint=red.getContext('2d');tint.globalCompositeOperation='source-in';
    tint.fillStyle='#bf3718';tint.fillRect(0,0,166,77);
    develop(page,(p,i,x,y,g)=>{
      const l=clamp((g-64)/133);
      p[i]=21+218*l;p[i+1]=34+195*l;p[i+2]=31+170*l;
    });
    // Bend the spine toward the tail, interpolating the ink between
    // adjacent rows so no gaps open up when the fish turns.
    function swimmer(body){
      const width=body.width,height=body.height;
      const c=surface(width,height+32),pen=c.getContext('2d');
      const a=body.getContext('2d').getImageData(0,0,width,height).data;
      const frame=pen.createImageData(width,c.height);
      return (x,y,scale,angle,beat)=>{
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);
        frame.data.fill(0);
        for(let j=0;j<width;j++){
          const tail=body===small?j/width:1-j/width;
          const dy=16+width*.065*tail**2*sin(beat-5*tail),mix=dy%1;
          for(let k=0;k<height;k++){
            const u=4*(j+k*width),v=u+4*width*Math.floor(dy);
            frame.data[v]=a[u];frame.data[v+1]=a[u+1];frame.data[v+2]=a[u+2];
            frame.data[v+3]=a[u+3]*(1-mix)+(k?a[u-4*width+3]*mix:0);
          }
        }
        pen.putImageData(frame,0,0);
        ctx.drawImage(c,-width/2,-c.height/2);
        ctx.restore();
      };
    }
    const lead=swimmer(large),follow=swimmer(small),young=swimmer(red);
    const span=Math.min(1220,418*w/360);
    return (t,flow,level,bands,hits,{travel,beat,bass,air,pitch})=>{
      const phase=t*.23+travel*1.03;
      const slide=34*sin(phase*.39);
      ctx.drawImage(page,610-span*.5+slide,0,span,418,0,0,w,360);
      const size=Math.min(1,w/713);
      // Ink spreads where a note breaks the surface. Open circles dissipate
      // at different speeds; the leading edge catches a little paper light.
      for(const hit of hits){
        const age=(t-hit.time)/2.4;
        const x=w*(.25+.50*hit.pitch),y=144+random(hit.time+hit.track)*147;
        const r=18+Math.sqrt(age)*(123+85*hit.power);
        ctx.save();ctx.translate(x,y);ctx.scale(1,.58);
        ctx.rotate(hit.time);
        for(let k=0;k<3;k++){
          const radius=r-k*(8+age*19);
          if(radius<2)continue;
          ctx.globalAlpha=(1-age)**3*(.79-.16*k);
          ctx.beginPath();ctx.arc(0,0,radius,1.7*k,1.7*k+4.6);
          ctx.strokeStyle=k===0?'#fffcdf':'#456f65';ctx.lineWidth=k===0?3:1.2;ctx.stroke();
          ctx.beginPath();ctx.arc(0,0,radius+3,1.7*k,1.7*k+2.66);
          ctx.strokeStyle='#6d9184';ctx.lineWidth=1.37;ctx.stroke();
        }
        ctx.restore();
      }
      // A slow turn in the water becomes a dart as the bass enters. The
      // fish seen end-on shorten; on the far side their tails bend away.
      function circle(draw,j,turn,depth,base){
        let dart=0;
        for(const hit of hits){
          const age=t-hit.time-j*.052;
          if(age>0)dart+=hit.power*Math.exp(-age*3.6)*sin(age*7.7)*(hit.track===j?1.6:.76);
        }
        const a=phase*(j===1?-.84:1)+turn+dart*.37;
        const x=w*(.515+.164*depth*sin(a))-.36*slide;
        const y=211-(pitch-.5)*57-(57+25*bass)*depth*cos(a)+22*dart;
        const heading=cos(a);
        const direction=Math.atan2(sin(a)*.66,heading);
        const bend=.21*sin(a*2+flow)-.38*dart;
        ctx.save();ctx.translate(x,y);ctx.rotate(direction+bend*heading);
        ctx.scale(.65+.35*Math.abs(heading),1);
        draw(0,0,base*size*(1+.15*cos(a)),0,t*4.7+travel*11+j+beat+air);
        ctx.restore();
      }
      circle(follow,1,PI+.36,1.17,.97);
      circle(lead,0,-.4,.87,1);
      circle(young,2,-1.46,.62,.54);
    };
  }

  // Snow sits on the upper edges of Hong Fan's bamboo. The image is split
  // by ink density so the foreground leaves move independently in a gust.
  function snow([image]){
    const W=image.width,H=image.height;
    const back=crop(image,0,0,W,H),near=crop(image,0,0,W,H);
    develop(back,(p,i,x,y,g)=>{
      const l=clamp((Math.max(117,g)-83)/122);
      p[i]=52+184*l;p[i+1]=84+159*l;p[i+2]=88+145*l;
    });
    develop(near,(p,i,x,y,g)=>{
      const l=clamp((g-36)/139);
      p[i]=3+139*l;p[i+1]=23+152*l;p[i+2]=20+139*l;
      p[i+3]=255*clamp((156-g)/43);
    });
    const size=Math.min(H-40,(W-161)*360/w),span=w*size/360;
    const left=W-span-28,top=(H-size)*.49;
    // Separate three clusters along the white spaces in the painting, so
    // each branch can spring back around its attachment to the stalk.
    function cluster(path,hingeX,hingeY){
      const leaves=crop(near,0,0,W,H),pen=leaves.getContext('2d');
      pen.globalCompositeOperation='destination-in';
      pen.fill(new Path2D(path));
      return {leaves,hingeX,hingeY};
    }
    const sprays=[
      cluster('M0 0H1520L1150 298L915 376L469 403L0 578Z',934,414),
      cluster('M0 578L469 403L915 376L1150 298L1440 1344H0Z',1075,1080),
      cluster('M1520 0H1728V1344H1440L1150 298Z',1674,1222)
    ];
    return (t,flow,level,bands,hits,{beat,bass,air,travel})=>{
      ctx.drawImage(back,left,top,span,size,0,0,w,360);
      const fall=28*t+travel*119;
      const wind=travel*94+flow*82;
      function flakes(start,end){
        for(let i=start;i<end;i++){
          const d=random(i+812)**3,rate=.61+d;
          const y=(random(i)*415+fall*rate)%415-26;
          const x=(w*random(i+413)-wind*rate+21*sin(t*rate+i)+18*sin(y*.018+travel))%w;
          const b=i<212?.39+d*.94:.68+2.48*d;
          ctx.globalAlpha=.39+.61*random(i+91);
          ctx.beginPath();
          ctx.ellipse(x<0?x+w:x,y,b*.67,b*(1.16+beat*2),.63+air*.45,0,tau);
          ctx.fillStyle='#fffff6';ctx.fill();
        }
      }
      flakes(0,212);
      ctx.globalAlpha=1;
      ctx.save();
      ctx.scale(360/size,360/size);ctx.translate(-left,-top);
      for(const [j,spray] of sprays.entries()){
        let gust=0;
        for(const hit of hits){
          const age=t-hit.time-.09*j;
          if(age<=0)continue;
          const effect=1/(.56+Math.abs(2*hit.pitch-j));
          gust+=effect*sin(age*(7+j))*Math.exp(-age*2.8)*hit.power;
        }
        const {leaves,hingeX,hingeY}=spray;
        const lean=.041*cos(travel*3+j)*bass-.127*Math.tanh(gust*1.48)-.063*air;
        ctx.save();ctx.translate(hingeX,hingeY);ctx.rotate(lean);
        ctx.drawImage(leaves,-hingeX,-hingeY);ctx.restore();
      }
      ctx.restore();
      // Shaken snow leaves a branch with its velocity, then falls under
      // gravity. Higher pitches shake loose snow nearer the canopy.
      for(const hit of hits){
        const age=t-hit.time;
        if(age>1.07)continue;
        const x=w*(.49+.35*random(hit.track+hit.time)),y=254-217*hit.pitch;
        ctx.globalAlpha=clamp(age*21)*(1-age/1.07);
        for(let j=0;j<64;j++){
          const seed=j+hit.time*114;
          const dx=(random(seed)-.73)*(97+age*230);
          const dy=age*(age*265-118*random(seed+71)*hit.power);
          disc(x+dx-age*age*89,y+dy+23*random(seed+183),.43+random(seed+33)**4*2.2,'#fffdf0');
        }
      }
      flakes(212,260);
    };
  }

  // A shadow play made from Yan Hui's procession. The figures are printed
  // twice, once in the light and once as a long foreshortened shadow.
  function parade(images){
    function player(n,x,y,b,h,joints){
      const img=images[n-8],k=img.width/600;
      const body=crop(img,x*k,y*k,b*k,h*k);
      // Suppress the uneven exposure of each photograph. Read contrast
      // against a small, local average of the silk and keep the dry lines.
      const small=crop(body,0,0,body.width,body.height,b/13,h/13);
      const wash=crop(small,0,0,small.width,small.height,body.width,body.height);
      const ground=wash.getContext('2d').getImageData(0,0,body.width,body.height).data;
      develop(body,(p,i,x,y,g)=>{
        const edge=Math.min(x,y,body.width-x,body.height-y);
        const ink=(ground[i+1]-g-4.6)/13+clamp((103-g)/20)*.82;
        p[i]=29;p[i+1]=13;p[i+2]=10;p[i+3]=255*clamp(ink)*clamp(edge/15);
      });
      // Cut the legs along the actual outlines. Each pair pivots about
      // the hips, including the acrobat who walks on his hands.
      const legs=joints.map(([cx,cy,path])=>{
        const limb=crop(body,0,0,body.width,body.height);
        for(const layer of [limb,body]){
          const pen=layer.getContext('2d');
          pen.setTransform(k,0,0,k,-x*k,-y*k);
          pen.globalCompositeOperation=layer===limb?'destination-in':'destination-out';
          pen.fill(new Path2D(path));
        }
        return {limb,x:cx-x,y:cy-y};
      });
      return {body,b,h,legs};
    }
    const troupe=[
      player(12,140,180,132,164,[[189,277,'M148 282L203 270L187 340H147Z'],[215,276,'M203 273L232 282L240 344H198Z']]),
      player(12,293,111,128,235,[[332,287,'M299 276L346 284L327 344H293Z'],[355,283,'M345 282L372 270L402 345H340Z']]),
      player(11,111,34,165,296,[[180,278,'M113 281L196 275L179 329H113Z'],[224,274,'M209 273L251 269L247 327H222L202 301Z']]),
      player(11,301,173,179,155,[[366,261,'M334 248L382 263L390 320H332Z'],[413,285,'M388 271L439 294L462 286L472 321L401 310Z']]),
      player(10,173,176,268,157,[[245,274,'M224 263L264 280L251 329H190V280Z'],[274,278,'M262 287L283 269L337 288V332H271Z']]),
      player(9,88,83,338,257,[[189,273,'M114 275H202L183 307L113 315Z'],[221,281,'M204 277L267 275L258 339H202Z']]),
      player(8,106,114,148,227,[[170,268,'M154 253L179 269L170 331H137Z'],[193,266,'M178 270L206 247L217 341H181Z']]),
      player(8,288,128,110,198,[[336,208,'M304 129H370V202L319 218Z']])
    ];
    const length=troupe.reduce((s,p)=>s+p.b+17,0);
    const paper=develop(crop(images[4],420,91,561,205,1260,651),(p,i,x,y,g)=>{
      const v=(g-114)*2.4;
      p[i]=194+v;p[i+1]=42+v*.73;p[i+2]=18+v*.34;
    });
    const stage=surface(2*w,720),pen=stage.getContext('2d');
    const shade=pen.createLinearGradient(0,0,0,720);
    shade.addColorStop(0,'#270700aa');shade.addColorStop(.59,'#a11e0500');
    shade.addColorStop(.81,'#81080033');shade.addColorStop(1,'#2e0600a6');
    pen.drawImage(paper,0,0,stage.width,720);
    pen.fillStyle=shade;pen.fillRect(0,0,stage.width,720);
    return (t,flow,level,bands,hits,{pitch,beat,air,travel})=>{
      ctx.drawImage(stage,0,0,w,360);
      const pace=travel*133+t*11,light=w*(.08+.83*pitch+.16*sin(travel*.95));
      ctx.save();
      ctx.globalCompositeOperation='screen';
      const g=ctx.createRadialGradient(light,196,12,light,196,179+beat*125+air*75);
      g.addColorStop(0,'#ffbd48');g.addColorStop(.39,'#ff7f1ccb');g.addColorStop(1,'#ee451000');
      solid(g);ctx.restore();
      const size=Math.min(.91,Math.max(.7,w/690));
      let left=-386+pace;
      for(const [j,actor] of troupe.entries()){
        const {body,b,h,legs}=actor;
        const x=((left+380)%length-380)*size;
        left+=b+17;
        if(x>w||x+b*size<0)continue;
        const step=pace*.074+j*1.41;
        let jump=0;
        for(const hit of hits){
          const age=(t-hit.time)-.32*Math.abs(hit.pitch-(x+b*size/2)/w);
          if(age>0&&age<.44)jump+=sin(age*PI/.44)*hit.power*(hit.track===j%4?1.58:.78);
        }
        jump=Math.tanh(jump);
        const lift=jump*Math.min(71,291-h*size)+8*Math.abs(sin(step));
        const sway=.092*cos(step)+jump*(j%2?.18:-.18);
        const cx=x+b/2*size;
        for(const shadow of [true,false]){
          ctx.save();ctx.translate(cx,294);
          if(shadow){
            ctx.globalAlpha=.52;
            ctx.transform(1,0,(light-cx)/321,-.32,0,0);
          }
          ctx.translate(0,-lift);ctx.rotate(sway);ctx.scale(size,size);
          ctx.translate(-b/2,-h);
          ctx.drawImage(body,0,0,b,h);
          for(const [k,leg] of legs.entries()){
            ctx.save();ctx.translate(leg.x,leg.y);
            ctx.rotate((k?1:-1)*(.24*sin(step)+jump*.22));
            ctx.drawImage(leg.limb,-leg.x,-leg.y,b,h);ctx.restore();
          }
          ctx.restore();
        }
      }
    };
  }

  // Three overlapping details of Zhu Yunming's handscroll. Keep the
  // boundaries between columns in source coordinates, reading right to left.
  function cursive(images){
    const strip=surface(3443,756),pen=strip.getContext('2d');
    pen.drawImage(images[2],0,-42);
    pen.drawImage(images[1],927,-42);
    pen.drawImage(images[0],1843,-42);
    // Boundaries pass between the strokes, including the long diagonals
    // that enter the neighboring column. Coordinates at half resolution.
    const gaps=[
      [182,0,176,61,196,105,186,155,198,242,204,351,197,378],
      [296,0,301,87,277,124,294,158,319,243,266,274,285,331,273,378],
      [405,0,399,94,433,121,399,147,377,200,399,248,392,378],
      [526,0,520,40,535,84,491,111,532,138,489,228,534,248,504,300,513,378],
      [629,0,633,40,609,71,600,121,623,203,609,273,586,378],
      [724,0,713,56,685,93,714,190,706,283,692,378],
      [818,0,797,53,832,98,833,183,799,198,830,303,823,378],
      [911,0,911,128,901,281,930,327,928,378],
      [1042,0,1043,110,1026,151,1034,200,1026,279,1041,378],
      [1129,0,1126,135,1147,186,1123,232,1100,313,1143,373,1143,378],
      [1202,0,1204,105,1230,161,1221,252,1219,378],
      [1308,0,1310,95,1294,155,1326,186,1310,257,1309,378],
      [1400,0,1393,91,1424,155,1391,211,1413,274,1397,378],
      [1508,0,1509,120,1535,165,1514,229,1525,298,1517,378]
    ];
    function edge(path,y){
      let k=0;
      while(y>path[k+3])k+=2;
      return path[k]+(path[k+2]-path[k])*(y-path[k+1])/(path[k+3]-path[k+1]);
    }
    // Extract the opacity once for the whole strip. Only the column at
    // the brush and the preceding one still have drying pigment.
    const pixels=pen.getImageData(0,0,strip.width,strip.height),ink=pixels.data;
    for(let j=0;j<ink.length;j+=4){
      ink[j+3]=255*clamp((153-ink[j+1])/94);
      ink[j]=18;ink[j+1]=23;ink[j+2]=20;
    }
    pen.putImageData(pixels,0,0);
    const cols=[];
    for(let i=0;i<gaps.length-1;i++){
      const a=gaps[i],b=gaps[i+1];
      const left=2*a[0],width=2*b[0]-left;
      const rows=Array.from({length:strip.height},(_,y)=>[
        Math.round(2*edge(a,y/2)),Math.round(2*edge(b,y/2))
      ]);
      const outline=new Path2D();
      for(let k=0;k<a.length;k+=2)outline.lineTo(2*a[k],2*a[k+1]);
      for(let k=b.length-2;k>=0;k-=2)outline.lineTo(2*b[k],2*b[k+1]);
      cols.unshift({left,width,rows,outline});
    }
    const tip=surface(Math.max(...cols.map(c=>c.width))+256,strip.height);
    const brush=tip.getContext('2d'),frame=brush.createImageData(tip.width,tip.height);
    function write(col,position,pressure){
      const p=frame.data;
      p.fill(0);
      for(let y=0;y<tip.height&&y<position+21;y++){
        const [lo,hi]=col.rows[y];
        const bend=35*sin(.035*y);
        for(let x=lo;x<hi;x++){
          const k=4*(y*strip.width+x);
          if(!ink[k+3])continue;
          const age=position-y-bend*(.5-(x-lo)/(hi-lo))-((x*67+y*79)%11);
          if(age<0)continue;
          const j=4*(y*tip.width+x-col.left+128);
          const v=clamp(1-age/(326+148*pressure));
          p[j]=18+(179+37*pressure)*v;p[j+1]=23+19*v;p[j+2]=20+4*v;
          p[j+3]=ink[k+3];
        }
      }
      brush.putImageData(frame,0,0);
    }
    const sheet=surface(620,340);
    develop(sheet,(p,i,x,y)=>{
      const g=13*(random(i)-.5)+1.8*sin(x*.027+sin(y*.013))+1.8*sin(y*.03);
      p[i]=239+g;p[i+1]=230+g;p[i+2]=210+g;p[i+3]=255;
    });
    return (t,flow,level,bands,hits,{beat,travel})=>{
      ctx.drawImage(sheet,0,0,w,360);
      const position=travel*1.61+.74,index=Math.floor(position)%cols.length;
      const u=position%1,s=.397;
      ctx.translate(w*.25-(1-u)*cols[index].width*s,30);
      ctx.scale(s,s);
      let x=0;
      for(let n=0;x<w/s+128;n++){
        const col=cols[(index-n+2*cols.length)%cols.length];
        if(n<2){
          write(col,(n+u)*815,beat);
          ctx.drawImage(tip,x-128,0);
          // Small wet transfers on the fibers directly under the nib.
          if(n===0&&u<.92&&beat>.01){
            const y=Math.floor(u*815),[lo,hi]=col.rows[y];
            for(let j=0;j<92;j++){
              const at=lo+Math.floor(random(17*j)*(hi-lo));
              if(ink[4*(y*strip.width+at)+3]<110)continue;
              const r=random(j)**4*42;
              ctx.globalAlpha=.74*beat;
              disc(x+at-col.left+r*cos(j),y+.69*r*sin(j),1+random(j+13)**6*6,'#ab3418');
            }
            ctx.globalAlpha=1;
          }
        }else{
          ctx.save();ctx.translate(x-col.left,0);
          ctx.clip(col.outline);ctx.drawImage(strip,0,0);ctx.restore();
        }
        x+=col.width;
      }
    };
  }

  // The strings and thirteen harmonic markers of a qin. The instrument
  // recedes to the right. A pluck excites several partials, with the higher
  // ones dying first. A sustained sound keeps its own register in motion.
  function strings(){
    const lacquer=surface(w*2,720),pen=lacquer.getContext('2d');
    const span=1.42*w;
    const line=(u,y)=>y*(1.15-.53*u)+(.5-u)*192;
    develop(lacquer,(p,i,x,y)=>{
      const u=x/lacquer.width,v=(y-390+u*274-137)/720;
      const streak=sin(498*v+sin(131*v+3*u)+4*cos(38*v-2*u));
      const light=Math.exp(-((v+.23)**2)*13)*(.55+.4*sin(5*u+1));
      const grain=(random(i)-.5)*17+streak*3;
      p[i]=18+light*81+grain;
      p[i+1]=11+light*20+grain*.6;
      p[i+2]=12+light*6+grain*.48;
      p[i+3]=255;
    });
    // Hairline fractures in the lacquer break across the grain.
    for(let j=0;j<620;j++){
      let x=random(j)*lacquer.width,y=random(j+81)*720;
      pen.beginPath();pen.moveTo(x,y);
      for(let k=0;k<10;k++){
        x+=9*random(118*j+k)-3;y+=2+random(57*j+k)*14;
        pen.lineTo(x,y);
      }
      pen.lineWidth=.45+random(j);pen.strokeStyle=j%4?'#170d0b65':'#d78c4829';pen.stroke();
    }
    pen.translate(w,390);pen.scale(2,2);
    const hui=[1/8,1/6,1/5,1/4,1/3,2/5,1/2,3/5,2/3,3/4,4/5,5/6,7/8];
    for(const u of hui){
      const x=span*(u-.5),y=line(u,-148),r=(u===.5?7.6:5.4)*(1.39-u*.71);
      const shell=pen.createLinearGradient(x-2,y-r,x+2,y+r);
      shell.addColorStop(0,'#bc905b');shell.addColorStop(.39,'#ffefcd');
      shell.addColorStop(.61,'#d7cfac');shell.addColorStop(1,'#7eac9c');
      pen.beginPath();pen.ellipse(x,y,r,r*.74,-.2,0,tau);
      pen.fillStyle=shell;pen.fill();pen.strokeStyle='#120d0c';pen.stroke();
    }
    const gilding=ctx.createLinearGradient(-w/2,0,w/2,0);
    ['#91704b','#ffedd1','#bd965f','#ece3c1','#bd8b58'].forEach((c,i)=>gilding.addColorStop(i/4,c));
    const count=96;
    const modes=Array.from({length:8},(_,m)=>Float32Array.from({length:count+1},(_,k)=>sin(k*m*PI/count)));
    const wave=new Float32Array(count+1);
    return (t,flow,level,bands,hits)=>{
      ctx.drawImage(lacquer,0,0,w,360);
      ctx.translate(w/2,195);
      for(let j=0;j<7;j++){
        const y=39*(j-3);
        let power=0;
        for(let i=3+j*8;i<11+j*8;i++)power=Math.max(power,bands[i]);
        wave.fill(0);
        for(const hit of hits){
          const age=t-hit.time;
          const strength=1/(1+2.4*(j-hit.pitch*6)**2);
          for(let m=1;m<=7;m++){
            const a=strength*(33+64*hit.power)*Math.exp(-age*(1.56+m*.51))
              *sin(m*age*(11+j))/(m*m);
            for(let k=0;k<=count;k++)wave[k]+=a*modes[m][k];
          }
        }
        const low=power*37*cos(t*(6+j)+j);
        const high=power*19*sin(t*(11+j)+j);
        for(let k=0;k<=count;k++)wave[k]+=low*modes[j%3+1][k]+high*modes[3+j%5][k];
        // The pluck travels outward in two directions as the note rings.
        for(const hit of hits){
          const age=t-hit.time;
          if(age>.69||Math.round(hit.pitch*6)!==j)continue;
          for(const sign of [-1,1]){
            const u=.48+sign*age*.66;
            ctx.globalAlpha=(1-age/.69)**2;
            disc((u-.5)*span,line(u,y),1.6+hit.power*2.5,'#ffb248');
          }
        }
        for(let strand=-10;strand<=10;strand++){
          const part=strand/10;
          ctx.beginPath();
          for(let k=0;k<=count;k++){
            const u=k/count;
            const offset=wave[k]*part+(1.84-.154*j)*part;
            ctx.lineTo((u-.5)*span,line(u,y+offset));
          }
          ctx.lineWidth=strand===0?1.23:.78;
          ctx.globalAlpha=strand===0?1:.39;
          ctx.strokeStyle=strand===0?gilding:'#f9d198';ctx.stroke();
        }
        ctx.globalAlpha=1;
      }
    };
  }

  const scenes={hills:moonrise,sail:gorge,koi:fish,bamboo:snow,lanterns:parade,cursive,silk:strings};
  let previous,run;
  return (name,...audio)=>{
    const scroll=studioScrolls[name];
    if(scroll&&!scroll.images){
      if(!scroll.ready)name='silk';
      else return;
    }
    if(previous!==name){run=scenes[name](scroll?.images);previous=name;}
    ctx.scale(height/360,height/360);
    run(...audio);
  };
}
