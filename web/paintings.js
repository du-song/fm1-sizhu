// SPDX-License-Identifier: GPL-3.0-only
// Cleveland Museum of Art, CC0. Accession and detail numbers in web/README.md.
// Only decode the selected scroll. The movie waits for the same source.
const studioScrolls={
  hills:{files:['mi-youren-1933.220.jpg']},
  sail:{files:['scrolls/1968.213.webp']},
  koi:{files:['bada-1953.247.jpg']},
  bamboo:{files:['scrolls/2023.161.webp']},
  plum:{files:['scrolls/1985.366.webp']},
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
    // Keep the original ochre wash under the gunwale. Fine ink lines
    // restore the reed canopy and the raised bow at video resolution.
    const skiff=surface(228,88),pen=skiff.getContext('2d');
    pen.scale(2,2);pen.translate(57,31);
    pen.globalAlpha=.5;pen.drawImage(boat,-53,-24,106,37);pen.globalAlpha=1;
    pen.fillStyle='#101e19';pen.strokeStyle='#bc8c54';pen.lineWidth=.84;
    const hull=new Path2D('M-46-4Q-9 3 47-11Q39-1 24 2Q-5 6-36 3Z');
    pen.fill(hull);pen.stroke(hull);
    pen.fillStyle='#482d1e';
    const hood=new Path2D('M-19-3Q-16-15-9-15L10-17Q18-17 21-6L-8-2Z');
    pen.fill(hood);pen.stroke(hood);
    pen.fillStyle='#14201b';pen.fill(new Path2D('M-18-3Q-14-23-7-3Z'));
    for(let j=0;j<7;j++){
      const x=4*j-9,y=-16-j*.3;
      pen.strokeStyle=j%3?'#cc8a4073':'#f4bf75a8';
      pen.beginPath();pen.moveTo(x,y);pen.quadraticCurveTo(x+5,y+3,x+6,y+11);pen.stroke();
    }
    pen.strokeStyle='#d9a25e';
    pen.stroke(new Path2D('M-47-5Q-4 1 47-12L50-14M-34-4L-37-21L-31-21V-17'));
    // Let a little of the water show through the dry brush.
    develop(skiff,(p,i,x,y)=>{
      const grain=random(i);
      p[i+3]*=.34+.64*grain+.18*sin(.18*x+.05*y);
      p[i]+=22*grain;p[i+1]+=12*grain;
    });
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
      // Travel downstream continuously. Sample a long swell at both ends
      // of the hull. Their mean is the waterline, their difference the pitch.
      const bx=(w*.32+68+10*t+9*flow+6*travel)%(w+136)-68;
      const phase=t*1.28+travel*.32;
      const swellAt=x=>2.2*sin(phase-x*.021)+1.1*sin(phase*.63+x*.043);
      const bow=swellAt(bx+41),stern=swellAt(bx-41);
      const by=292+(bow+stern)*.5+6*sin(phase*.18);
      const pitchBoat=Math.atan2(bow-stern,82);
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
        ctx.globalAlpha=(1-age)**2*(.29+hit.power*.4);
        ctx.strokeStyle='#fdd490';ctx.lineWidth=1.45-age;
        for(let i=0;i<4;i++){
          const r=Math.sqrt(age)*(97+hit.power*121)-i*14;
          if(r<=0)continue;
          const y=265+random(hit.time+hit.track)*68;
          ctx.beginPath();
          ctx.ellipse(x,y,r,r*.114,0,.12+i*.1,2.96);
          ctx.stroke();ctx.beginPath();ctx.ellipse(x,y,r,r*.114,0,3.41,5.24+i*.23);
          ctx.stroke();
        }
      }
      ctx.globalAlpha=1;
      // A low broken wake trails the stern and disperses into the silk.
      const trail=by+3-37*pitchBoat;
      for(let j=0;j<32;j++){
        const u=(random(j)+t*.45+travel*.15)%1;
        const y=trail+(j%2?1:-1)*u*7+1.4*sin(j+phase*2);
        ctx.fillStyle='#eed8a2';ctx.globalAlpha=(1-u)*(.19+.35*random(j+25));
        ctx.fillRect(bx-33-82*u,y,3+16*random(j+14),.67);
      }
      // Reflect the same hull in short strips, breaking the lantern light
      // at the surface. The lamp and its reflection share the boat's roll.
      for(let j=0;j<20;j++){
        const shimmer=sin(j*1.6+phase*2)*(.6+j*.28);
        ctx.globalAlpha=.39*(1-j/20);
        ctx.drawImage(skiff,0,66-j*3,228,3,bx-57+shimmer,by+4+j,114,1.15);
        ctx.fillStyle='#ffb446';ctx.globalAlpha=(1-j/20)*(.42+.24*beat);
        ctx.fillRect(bx-34+shimmer*1.66,trail+3+j,2+5*random(j+51),.85);
      }
      ctx.globalAlpha=1;
      ctx.save();ctx.translate(bx,by);ctx.rotate(pitchBoat);
      ctx.drawImage(skiff,-57,-31,114,44);
      ctx.beginPath();ctx.moveTo(-24,-7);ctx.lineTo(-49,4+1.4*sin(phase));
      ctx.lineWidth=.85;ctx.strokeStyle='#b68c58b5';ctx.stroke();
      disc(-31,-15,2.6+beat*.54,'#df5a21d9');
      disc(-31,-15,1.4+beat*.62,'#ffdb80');
      ctx.restore();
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
    // Cut out the junk, including the rigging, oars and pennant. Move
    // this as one rigid piece over the river, keeping the cliff still.
    const hull=new Path2D(
      'M337 544Q355 502 429 537L442 521L468 528L456 551L510 564L570 557'+
      'L593 519L663 503L718 497L699 578L687 596Q743 604 737 643L766 649'+
      'L816 700Q788 750 623 733C482 705 339 701 337 544Z');
    const mast=new Path2D('M663 507L684 254L692 254L691 290Q712 283 750 282Q719 298 691 306L678 504Z');
    const ropes=new Path2D('M665 315L709 275M686 300Q705 417 644 510M687 301Q747 446 691 505');
    const oars=new Path2D('M514 646L393 678M630 672L533 714M646 704L616 738M710 684L771 739M781 680L847 743');
    const junk=surface(W,H),ink=junk.getContext('2d');
    ink.lineJoin='round';
    for(let j=5;j>=1;j--){
      ink.globalAlpha=.32;ink.lineWidth=3*j;ink.stroke(hull);
    }
    ink.globalAlpha=1;ink.fill(hull);ink.fill(mast);
    ink.lineWidth=3;ink.stroke(ropes);ink.lineWidth=6;ink.stroke(oars);
    const cut=ink.getImageData(0,0,W,H).data;
    const pixels=new Uint32Array(paper.buffer);
    src.set(pixels);
    pen.putImageData(frame,0,0);
    ink.globalCompositeOperation='source-in';ink.drawImage(plate,0,0);
    const boat=crop(junk,324,240,548,520);
    const phaseAt=new Uint8Array(W*H),riverPixels=[];
    const steps=[1,-1,W,-W];
    for(let y=20;y<H-20;y++){
      for(let x=16;x<W-16;x++){
        const i=y*W+x;
        // Refill the narrow areas the moving boat can uncover with nearby
        // rock or foam from the same side of the silhouette.
        if(cut[4*i+3]>188){
          findEdge:for(let d=1;d<=30;d++){
            for(const step of steps){
              const near=i+step*d;
              if(cut[near*4+3]>188)continue;
              const reflected=near+step*d;
              pixels[i]=src[cut[reflected*4+3]>188?near:reflected];
              break findEdge;
            }
          }
        }
        if(!mask[i*4])continue;
        riverPixels.push(i);
        phaseAt[i]=Math.round(.83*y+.55*x+14*sin(y*.034+x*.026)+6*sin(x*.043));
      }
    }
    src.set(pixels);
    const river=new Uint32Array(riverPixels);
    const across=new Float32Array(H),down=new Float32Array(H);
    for(let y=0;y<H;y++){
      const bend=clamp((y-265)/563)*PI/2;
      across[y]=sin(bend);down[y]=cos(bend);
    }
    const dye=new Uint8Array(256),current=new Float32Array(256);
    return (t,flow,level,bands,hits,{beat,air,travel})=>{
      const phase=t*2.5+travel*1.6;
      for(let i=0;i<256;i++){
        const a=i*tau/256;
        current[i]=(sin(3*a-phase)+.43*sin(7*a-phase*1.73))*(2.2+4*level+1.8*beat);
        const light=clamp((sin(5*a-2*phase)+.54*sin(13*a-3*phase)-.48+beat)*.69);
        dye[i]=Math.round(light*15);
      }
      for(let j=0;j<river.length;j++){
        const i=river[j],k=phaseAt[i],d=mask[i*4];
        const shift=current[k]*d/255,y=i/W|0;
        const sample=src[i+Math.round(shift*across[y])+Math.round(shift*down[y])*W];
        pixels[i]=sample+(dye[k]*d>>8)*0x020202;
      }
      pen.putImageData(frame,0,0);
      const dh=Math.min(872,W*360/w)*(.927+.048*cos(travel*.31)),dw=dh*w/360;
      const left=(W-dw)*(.45+.22*sin(travel*.28)),top=Math.min(880-dh,565-dh*.5);
      ctx.translate(-left*360/dh,-top*360/dh);ctx.scale(360/dh,360/dh);
      ctx.drawImage(plate,0,0);
      // A crest reaches the bow first, then the stern. Bass notes add
      // momentum over a few tenths of a second and decay into the swell.
      function swell(delay){
        const a=t-delay;
        let y=5.3*sin(2.1*a+flow*.58)+2.7*sin(3.72*a+.7);
        for(const hit of hits){
          const age=a-hit.time;
          if(age<=0)continue;
          const push=hit.power*(1.1-hit.pitch*.84);
          y-=push*80*age*Math.exp(-age*3.1)*sin(age*4.2);
        }
        return 13*Math.tanh(y/13);
      }
      const bow=swell(0),stern=swell(.47);
      ctx.translate(575+6*sin(t*.84+flow*.43),635+(bow+stern)/2);
      ctx.rotate(Math.atan2(stern-bow,431));ctx.translate(-575,-635);
      ctx.drawImage(boat,324,240);
      // Fine broken edges of foam travel along the waterline, with the
      // highest spray where the upstream end meets a wave.
      for(let j=0;j<59;j++){
        const u=(random(j)+phase*.077)%1;
        const x=351+435*u*u,y=570+154*(1-(1-u)**3)+random(j+84)*14;
        ctx.globalAlpha=(.29+.42*beat)*sin(PI*u);
        ctx.strokeStyle='#e8f1d9';ctx.lineWidth=1+random(j+11)*1.8;
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+6,y-6,x+13,y-2);ctx.stroke();
      }
      for(const hit of hits){
        const age=t-hit.time;
        if(age>.62)continue;
        ctx.globalAlpha=.81*(1-age/.62)**1.4;
        for(let j=0;j<44;j++){
          const seed=hit.time+j,base=random(seed);
          const x=346+base*32+age*(random(seed+66)-.56)*164;
          const speed=(.56+hit.power+.26*air)*(48+random(seed+131)*166);
          const y=568+base*55+age*(508*age-speed);
          if(y>603+base*55)continue;
          disc(x,y,.68+random(seed+109)**4*2.6,'#eef5e1');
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
    develop(page,(p,i,x,y,g)=>{
      const l=clamp((g-64)/133);
      p[i]=21+218*l;p[i+1]=34+195*l;p[i+2]=31+170*l;
    });
    // Swim in depth. Each rib takes the heading the nose had a little
    // earlier, so a turn runs down the spine and the back stays uppermost.
    function swimmer(body,length,reach,depth,offset,speed,color=[7,24,20]){
      const b=body.width,h=body.height;
      const ink=body.getContext('2d').getImageData(0,0,b,h).data;
      const tile=surface(2*b+6,h+58),pen=tile.getContext('2d');
      const frame=pen.createImageData(tile.width,tile.height),p=frame.data;
      const scale=length/b*Math.min(1,w/640);
      const radius=w*reach,lag=scale*b/radius;
      // Wrap the ink around a cross-section taken from the back and belly
      // in each column. Both flanks meet at the edges and at the mouth.
      const outline=new Float32Array(b*h);
      for(let i=0;i<b;i++){
        let top=h,bottom=0;
        for(let j=0;j<h;j++){
          if(ink[(j*b+i)*4+3]<64)continue;
          top=Math.min(top,j);bottom=j;
        }
        for(let j=top;j<bottom;j++){
          outline[j*b+i]=Math.sqrt((j-top)*(bottom-j))*.58;
        }
      }
      // Dry brush gaps belong to the pigment, not the contour of the fish.
      const thickness=new Float32Array(b*h);
      for(let j=0;j<h;j++){
        for(let i=0;i<b;i++){
          let sum=0;
          for(let k=Math.max(0,i-5);k<=Math.min(b-1,i+5);k++){
            sum+=outline[j*b+k]*(6-Math.abs(i-k));
          }
          thickness[j*b+i]=sum/36;
        }
      }
      function imprint(x,y,alpha){
        const px=Math.floor(x),py=Math.floor(y);
        const dst=4*(py*tile.width+px);
        for(let r=0;r<2;r++){
          for(let q=0;q<2;q++){
            const at=dst+4*(r*tile.width+q);
            const cover=alpha*(1-Math.abs(x-px-q))*(1-Math.abs(y-py-r));
            p[at]=color[0];p[at+1]=color[1];p[at+2]=color[2];
            p[at+3]+=cover;
          }
        }
      }
      return (t,travel,flow,slide)=>{
        // Time and accumulated sound energy can only advance the fish.
        // A fading attack thus slows a swimmer without pulling it backwards.
        const a=offset+speed*(t*.22+travel*.41+flow*.17);
        const beat=t*5.4+travel*7+offset*8;
        const x=w*.5+radius*sin(a)-slide*.3;
        const y=depth+23*cos(a)+12*sin(2*a+offset)+5*sin(travel*.89+offset);
        p.fill(0);
        let sx=b+3;
        for(let k=0;k<b;k++){
          const u=k/(b-1),angle=a-lag*u;
          const yaw=Math.atan2(.47*sin(angle),cos(angle));
          const stroke=sin(beat-5*u)*u*u;
          const heading=cos(yaw+stroke*.52);
          // Round the flank towards the viewer. Both sides become visible
          // briefly when the nose points directly into or out of the page.
          const flank=sin(yaw)*clamp((.82-u)*6);
          const facing=clamp(.5+heading*.94);
          const sy=29+h/2+u*(6*sin(2*a+offset)+17*sin(a))+stroke*b*.046;
          const col=body===small?k:b-1-k;
          // The original two brush drawings face opposite ways, with
          // their noses a little below the center of each crop.
          const center=body===small?38-27*u:48-12*u;
          for(let j=0;j<h;j++){
            const alpha=ink[4*(j*b+col)+3];
            if(!alpha)continue;
            const y=sy+j-center;
            const side=flank*thickness[j*b+col];
            if(facing>0)imprint(sx+side,y,alpha*facing);
            if(facing<1)imprint(sx-side,y,alpha*(1-facing));
          }
          sx-=heading;
        }
        pen.putImageData(frame,0,0);
        const size=scale*(1+.092*cos(a));
        ctx.save();ctx.translate(x,y);ctx.scale(size,size);
        ctx.globalAlpha=.89+.11*cos(a);
        ctx.drawImage(tile,-b-3,-tile.height/2);
        ctx.restore();
      };
    }
    const lead=swimmer(large,119,.17,174,.38,1);
    const follow=swimmer(small,75,.184,273,3.28,.86);
    const young=swimmer(large,66,.154,227,-.64,1.12,[191,55,24]);
    const span=Math.min(1160,418*w/360);
    return (t,flow,level,bands,hits,{travel})=>{
      const slide=21*sin(travel*.21);
      ctx.drawImage(page,610-span*.5+slide,0,span,418,0,0,w,360);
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
      follow(t,travel,flow,slide);
      young(t,travel,flow,slide);
      lead(t,travel,flow,slide);
    };
  }

  function createBreeze(){
    const wind=new Float32Array(17),gusts=[];
    // A chord sends one gust across the painting. Keep its direction as it
    // travels, so a new phrase can turn the wind first at the far edge.
    function update(t,hits,travel,flow,air,bass){
      while(gusts.length&&t-gusts[0].time>2.4)gusts.shift();
      const phase=.73*travel+.42*flow+.55;
      const latest=gusts.at(-1)?.time??-1;
      for(let i=0;i<hits.length;){
        const {time}=hits[i];
        if(time<=latest){i++;continue;}
        let energy=0,weighted=0;
        while(i<hits.length&&hits[i].time===time){
          const {pitch,power}=hits[i++];
          energy+=power*power;weighted+=pitch*power*power;
        }
        if(!energy)continue;
        const pitch=weighted/energy,power=Math.sqrt(energy);
        // Follow the register of this phrase. A low instrument can then
        // turn the breeze with the same intervals as a high one.
        const previous=gusts.at(-1);
        const change=(previous?.center??.54)-pitch;
        const center=previous?pitch+.78*change:pitch;
        const direction=Math.tanh(1.7*(2.8*change-sin(phase)));
        const force=direction*power*(.8+.48*bass+.28*air);
        gusts.push({time,pitch,center,power,force,crossing:.61-.24*clamp(power)});
      }
      for(let i=0;i<wind.length;i++){
        const u=i/16;
        let pressure=0;
        for(const gust of gusts){
          const a=ageAt(gust,t,u);
          if(a>0)pressure+=gust.force*a*12*Math.exp(-(3.4+1.6*gust.pitch)*a);
        }
        wind[i]=185*Math.tanh(.82*pressure)-(32*air+17*bass)*sin(phase+.53*u)
          +12*sin(t*1.38)*sin(u*3+travel);
      }
    }
    function ageAt(gust,t,u){
      return t-gust.time-(gust.force>0?u:1-u)*gust.crossing;
    }
    function sample(u){
      const x=clamp(u)*15.999,i=Math.floor(x);
      return wind[i]+(wind[i+1]-wind[i])*(x-i);
    }
    return {gusts,wind,update,ageAt,sample};
  }

  // Integrate in small steps. A branch keeps bending through a lull,
  // then rebounds a little past its resting angle.
  function spring(branch,target,rate,dt){
    for(let elapsed=0;elapsed<dt;elapsed+=1/90){
      const step=Math.min(1/90,dt-elapsed);
      branch.velocity+=step*rate*(rate*(target-branch.bend)-1.15*branch.velocity);
      branch.bend+=step*branch.velocity;
    }
  }

  // Hong Fan's grove. Follow the joints up from the roots: each spray
  // bends at its own node and carries the next node with it.
  function snow([image]){
    const W=image.width,H=image.height,k=W/1152;
    const grain=crop(image,122,956,180,152).getContext('2d').getImageData(0,0,180,152).data;
    // Keep the grain still behind both layers of ink. Preserve the white
    // strokes of snow as well as the grey leaves in the distant wash.
    const mist=y=>.65-.16*(1-y/H)**2;
    const paper=develop(surface(W,H),(p,i,x,y)=>{
      const u=Math.abs(x%359-179),v=Math.abs(y%303-151);
      const l=mist(y)+(grain[4*(v*180+u)+1]-153)*.006;
      p[i]=40+197*l;p[i+1]=79+165*l;p[i+2]=86+154*l;p[i+3]=255;
    });
    const farInk=develop(crop(image,0,0,W,H),(p,i,x,y,g)=>{
      const l=clamp((g-78)/127);
      p[i]=40+197*l;p[i+1]=79+165*l;p[i+2]=86+154*l;
      p[i+3]=255*clamp((g-90)/37)*clamp((Math.abs(l-mist(y))-.018)*14);
    });
    const nearInk=develop(crop(image,0,0,W,H),(p,i,x,y,g)=>{
      const l=clamp((g-36)/139);
      p[i]=3+139*l;p[i+1]=23+152*l;p[i+2]=20+139*l;
      p[i+3]=255*clamp((127-g)/32);
    });
    const size=Math.min(H-104,(W-206)*360/w),span=w*size/360;
    const left=(W-span-109)/k,top=(H-size)*.49/k,scale=360*k/size;
    // Work in scroll coordinates. The final pairs mark the upper edges of
    // leaves where snow collects and from which wind can lift loose powder.
    function fan(x,y,parent,flex,box,outline,ledges){
      const [l,u,b,h]=box,tile=surface(b*k,h*k),pen=tile.getContext('2d');
      pen.scale(k,k);pen.translate(-l,-u);
      const mask=new Path2D(outline);
      pen.clip(mask);
      pen.drawImage(ledges?nearInk:farInk,0,0,W/k,H/k);
      pen.globalCompositeOperation='destination-out';
      pen.globalAlpha=.24;
      for(let j=1;j<=6;j++){pen.lineWidth=j*5;pen.stroke(mask);}
      return {x,y,parent,flex,box,tile,ledges};
    }
    const grove=[
      fan(745,874,-1,.022,[310,0,511,896],
        'M339 0H689L741 355L688 439L784 686L821 896H310L393 608L552 524L476 287L405 259Z'),
      fan(491,269,0,-.026,[64,236,474,433],
        'M64 417L303 239L441 252L500 264L538 355L459 507L363 669L163 578Z'),
      fan(293,-96,-1,-.031,[0,0,397,240],
        'M0 0H397L346 142L134 240L0 218Z'),
      fan(927,878,-1,.014,[634,0,379,896],
        'M665 0H951L987 267L854 426L1013 896H839L634 456L705 327Z'),
      fan(1086,865,-1,.019,[803,0,349,896],
        'M913 0H1152V896H977L803 412L959 290Z')
    ];
    const stalks=[
      fan(981,880,-1,.041,[690,625,346,271],
        'M690 755L780 674L850 654L924 625L982 669L1036 896H690Z',[[783,689],[858,673],[935,683]]),
      fan(855,654,0,.057,[481,409,457,286],
        'M481 538L551 505L656 452L686 447L733 418L825 409L938 537L871 669L855 660L780 674L690 695L610 630Z',[[607,492],[686,464],[768,483],[830,542]]),
      fan(725,450,1,.061,[398,220,418,288],
        'M398 345L556 277L638 246L723 247L803 230L816 355L731 434L725 460L655 455L553 508L398 476Z',[[519,333],[574,292],[664,287],[723,283]]),
      fan(640,262,2,.091,[346,0,463,310],
        'M346 0H809V207L640 265L556 277L369 310Z',[[465,132],[540,87],[616,143]]),
      fan(1029,850,-1,.052,[844,566,308,330],
        'M844 652L946 566L1002 579L1152 570V896H1007L995 689L935 630Z',[[934,599],[1017,613],[1085,615]]),
      fan(1005,573,4,.083,[824,257,328,329],
        'M824 412L1024 351L1152 257V586L1001 581L940 562L916 490L847 480Z',[[925,429],[984,402],[1064,414],[1116,383]])
    ];

    const {gusts,wind,update,ageAt,sample}=createBreeze();
    const flakes=[],powder=[],distant=245;
    let last=0,nextShake=0;
    function reset(t){
      last=nextShake=t;
      flakes.length=powder.length=gusts.length=0;
      for(const s of [...grove,...stalks]){s.ax=s.x;s.ay=s.y;s.angle=s.bend=s.velocity=0;}
      for(let i=0;i<304;i++){
        const d=i<distant?.12+.43*random(i+811):.61+.39*random(i+811);
        flakes.push({x:w*random(i+117),y:360*random(i),d,vx:0,vy:0,
          speed:12+62*d,r:.32+2.12*d*d,phase:i*2.39,opacity:.42+.56*random(i+63)});
      }
    }
    function snowflakes(particles,start,end,t,dt,travel){
      ctx.fillStyle='#fffff7';
      for(let j=start;j<end;j++){
        const f=particles[j],gust=sample(f.x/w);
        // Let small flakes ride eddies while heavier flakes lag behind.
        const swirl=sin(t*1.68+f.y*.023+f.x*.014+travel*.58);
        const drift=sin(f.phase+t*(1.15+f.d));
        const vx=(gust*(1+.3*swirl)+19*drift)*(.32+f.d);
        const vy=f.speed+Math.abs(gust)*(.24*swirl-.14)+drift*7;
        const drag=1-Math.exp(-dt*(6-3*f.d));
        f.vx+=(vx-f.vx)*drag;f.vy+=(vy-f.vy)*drag;
        f.x+=dt*f.vx;f.y+=dt*f.vy;
        if(!f.end){
          if(f.x<-10)f.x+=w+20;
          if(f.x>w+10)f.x-=w+20;
          if(f.y>370)f.y-=380;
          if(f.y<-10)f.y+=380;
        }
        const trail=Math.min(3.6,Math.hypot(f.vx,f.vy)*(f.end?.004:.009));
        ctx.globalAlpha=f.opacity*(f.end?clamp((f.end-t)*1.55):.74+.26*clamp(Math.abs(gust)/110));
        ctx.beginPath();
        ctx.ellipse(f.x,f.y,f.r+trail,f.r,Math.atan2(f.vy,f.vx),0,tau);
        ctx.fill();
      }
      ctx.globalAlpha=1;
    }
    function bamboo(layer,t,dt,hit){
      ctx.save();ctx.scale(scale,scale);ctx.translate(-left,-top);
      let shed,tip;
      if(hit){
        let closest=Infinity;
        for(const s of stalks){
          for(const point of s.ledges){
            const x=(point[0]-left)*scale,y=(point[1]-top)*scale;
            if(x<12||x>w-12||y<6||y>320)continue;
            const score=Math.abs(y-(295-261*hit.pitch))+68*random(point[0]+hit.time);
            if(score<closest){closest=score;shed=s;tip=point;}
          }
        }
        nextShake=t+.57+.51*random(hit.time);
      }
      const far=layer===grove;
      for(const s of layer){
        const parent=layer[s.parent],a=parent?.angle||0;
        const px=parent?s.x-parent.x:0,py=parent?s.y-parent.y:0;
        const ax=parent?parent.ax+px*cos(a)-py*sin(a):s.x;
        const ay=parent?parent.ay+py*cos(a)+px*sin(a):s.y;
        const u=clamp((s.x-left)*scale/w);
        let response=0;
        for(const gust of gusts){
          const age=ageAt(gust,t,u);
          if(age<=0)continue;
          const distance=Math.abs((s.y-170)/720-(1-gust.pitch));
          response+=gust.force*sin(age*(3.6+38*Math.abs(s.flex)))*Math.exp(-age*2.35-2*distance);
        }
        const pressure=wind[Math.round(u*16)];
        spring(s,s.flex*Math.tanh(pressure/195+response*1.36),(far?4:7)+64*Math.abs(s.flex),dt);
        const angle=a+s.bend;
        ctx.save();ctx.translate(ax,ay);ctx.rotate(angle);ctx.translate(-s.x,-s.y);
        ctx.drawImage(s.tile,...s.box);ctx.restore();
        if(s===shed&&dt>0){
          const [x,y]=tip;
          const dx=(x-s.x)*cos(angle)-(y-s.y)*sin(angle),dy=(x-s.x)*sin(angle)+(y-s.y)*cos(angle);
          const vx=(ax-s.ax-(angle-s.angle)*dy)*scale/dt,vy=(ay-s.ay+(angle-s.angle)*dx)*scale/dt;
          for(let j=0;j<9+clamp(hit.power)*11;j++){
            const seed=t*31+j;
            powder.push({x:(ax+dx-left)*scale+18*(random(seed)-.5),y:(ay+dy-top)*scale+3*random(seed+13),
              vx:vx+pressure*.26+116*(random(seed+1)-.5),vy:vy-56*random(seed+2),speed:40+67*random(seed+3),
              phase:seed,d:.55,r:.32+random(seed+6)**3*1.4,opacity:.91,end:t+1+random(seed+5)});
          }
        }
        s.ax=ax;s.ay=ay;s.angle=angle;
      }
      ctx.restore();
    }
    return (t,flow,level,bands,hits,{travel,air,bass})=>{
      if(!flakes.length||t<last||t-last>.35)reset(t);
      const dt=Math.min(t-last,.08);
      update(t,hits,travel,flow,air,bass);
      ctx.drawImage(paper,left*k,top*k,span,size,0,0,w,360);
      bamboo(grove,t,dt);
      snowflakes(flakes,0,distant,t,dt,travel);
      // Let a gust from the left reach the foreground leaves before
      // shaking powder loose on the right.
      const hit=gusts.find(g=>g.time>=nextShake&&ageAt(g,t,.7)>=.19&&ageAt(g,t,.7)<.39);
      bamboo(stalks,t,dt,hit);
      for(let i=powder.length-1;i>=0;i--)if(powder[i].end<t)powder.splice(i,1);
      snowflakes(powder,0,powder.length,t,dt,travel);
      snowflakes(flakes,distant,flakes.length,t,dt,travel);
      last=t;
    };
  }

  // Wang Shishen's plum. Take the grain from an unpainted patch of the
  // scroll so the branches can move without leaving ink on the paper.
  function plumBlossom([image]){
    const W=image.width,H=image.height;
    const span=Math.min(1220,878*w/360),left=770-span/2,top=467-span*180/w;
    const {gusts,update,ageAt,sample}=createBreeze();
    const fiber=crop(image,610,226,208,180).getContext('2d').getImageData(0,0,208,180).data;
    const paper=develop(surface(W,H),(p,i,x,y)=>{
      const u=Math.abs(x%415-207),v=Math.abs(y%359-179);
      const grain=(fiber[(v*208+u)*4+1]-174)*1.12;
      const light=clamp(1.04-Math.hypot((x-581)/1170,(y-635)/824)+.025*sin(y*.025+sin(x*.008)));
      p[i]=140+112*light+grain;
      p[i+1]=185+50*light+grain;
      p[i+2]=176+29*light+grain;
      p[i+3]=255;
    });
    const trunk=develop(crop(image,0,0,W,H),(p,i,x,y,g)=>{
      p[i]=28+g*.12;p[i+1]=36+g*.09;p[i+2]=34+g*.07;
      p[i+3]=255*clamp((165-g)/127);
    });

    // Cut through the blank paper between twigs. Each cut crosses the wood
    // only at a fork, where the cutout and the fixed limb share a pivot.
    function twig(x,y,flex,points,flowers,parent){
      const mask=new Path2D();
      let l=W,r=0,top=H,bottom=0;
      for(let k=0;k<points.length;k+=2){
        const a=points[k],b=points[k+1];
        mask.lineTo(a,b);
        l=Math.min(l,a);r=Math.max(r,a);top=Math.min(top,b);bottom=Math.max(bottom,b);
      }
      mask.closePath();
      const tile=surface(r-l,bottom-top),pen=tile.getContext('2d');
      pen.translate(-l,-top);pen.clip(mask);pen.drawImage(trunk,0,0);
      const base=trunk.getContext('2d');
      // Leave a little overlap at the hinge, even at maximum deflection.
      base.save();base.clip(mask);base.beginPath();base.rect(l,top,r-l,bottom-top);
      base.moveTo(x+10,y);base.arc(x,y,10,0,tau);base.clip('evenodd');base.clearRect(l,top,r-l,bottom-top);base.restore();
      // Sample the breeze at the blossoms, out along the twig from its pivot.
      const crown=flowers.reduce((sum,[cx])=>sum+cx,0)/flowers.length;
      const u=clamp((crown-left)/span);
      return {x,y,flex,flowers,tile,l,top,parent,u,bend:0,velocity:0};
    }
    const sprays=[
      twig(403,193,.125,[0,465,154,426,211,289,388,164,413,210,385,362,399,472,355,702,171,998,0,998],
        [[111,585],[190,576],[166,649],[242,537],[230,420],[217,438],[281,614],[271,518],[311,507],[336,523],[321,438],[344,465],[370,451]]),
      twig(634,650,-.125,[393,395,497,277,675,274,722,551,649,629,614,674,419,614],
        [[459,511],[492,551],[537,534],[548,585],[577,532],[599,560],[612,602]],2),
      twig(883,887,-.064,[587,655,626,596,733,546,969,545,993,676,1082,699,1084,720,1013,731,970,803,898,858,866,909],
        [[795,704],[810,744],[853,674],[891,656],[892,689],[889,756],[922,759],[952,760]]),
      twig(1064,462,-.17,[766,380,935,381,987,409,1046,427,1066,448,1064,483,934,523,788,494],
        [[940,493],[980,464],[1007,437]]),
      twig(1109,756,-.153,[993,525,1095,506,1151,663,1133,702,1102,768,1082,699,1004,679],
        [[1077,687],[1100,648],[1123,675]],6),
      twig(1155,434,-.195,[1040,271,1179,302,1180,430,1141,437,1113,414,1070,398],
        [[1095,391],[1146,397]]),
      twig(1064,866,-.074,[972,533,1086,480,1140,492,1170,478,1215,455,1249,388,1280,447,1261,481,1291,518,1295,553,1253,631,1221,722,1095,836,1083,872,1000,856,971,805,1013,731,1084,720,1082,699,993,676],
        [[1069,739],[1137,769],[1161,496],[1188,510],[1246,476],[1250,542],[1251,591],[1265,615]]),
      twig(1346,481,-.105,[948,0,1412,0,1412,480,1325,483,1280,447,1249,388,1198,403,1179,302,1040,271],
        [[1240,349],[1278,339],[1256,285],[1320,306],[1302,417],[1135,184],[1114,147]])
    ];
    const petal=new Path2D('M0 1Q-21-8-13-22C-10-29-6-27-1-29C12-33 18-16 10-9Q7-4 0 1Z');
    const washes=['#cf565c','#ed906f'].map(color=>{
      const dye=ctx.createLinearGradient(0,0,0,-30);
      dye.addColorStop(0,'#b4474a');dye.addColorStop(.56,color);dye.addColorStop(1,'#f6b49d86');
      return dye;
    });
    const falling=[],remaining=[];
    let last=0,nextDrop=0,pending;
    function drift(t,dt){
      for(let i=falling.length-1;i>=0;i--){
        const p=falling[i],age=t-p.start;
        if(p.y>H||p.x<0||p.x>W||age>13){falling.splice(i,1);continue;}
        // As a petal turns, its broad face catches the wind and lifts it.
        // Lighter petals turn with a new gust sooner and drift farther.
        const step=Math.min(dt,age);
        const gust=sample((p.x-left)/span)*p.catchWind;
        p.phase+=step*(p.rate+.007*Math.abs(p.vx));
        const a=p.phase;
        const roll=sin(a+.44*sin(a*.63));
        const face=Math.abs(cos(a)),eddy=sin(p.y*.012+p.x*.005+t*1.31);
        const wind=gust*(.7+.4*face+.16*eddy)+24*eddy+49*roll;
        const lift=Math.abs(gust)*face*(.18+.22*eddy);
        p.vx+=(wind-p.vx)*(1-Math.exp(-step*3.2*p.catchWind));
        p.vy+=(p.speed*(.6+.82*roll*roll)-lift-p.vy)*(1-Math.exp(-step*4.1));
        p.x+=p.vx*step;p.y+=p.vy*step;
        ctx.save();ctx.translate(p.x,p.y);
        ctx.rotate(.72*roll+.62*Math.atan2(p.vx,p.speed)+.31*cos(a*.66)+p.tilt);
        ctx.scale(p.scale,p.scale*(.16+.84*face));
        ctx.translate(0,15);
        ctx.globalAlpha=.94*clamp(13-age);
        ctx.fillStyle=washes[cos(a)>0?0:1];ctx.fill(petal);
        ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(2,-13,-6,-24);
        ctx.strokeStyle='#ffe7c0a6';ctx.lineWidth=1.75;ctx.stroke();
        ctx.restore();
      }
    }

    return (t,flow,level,bands,hits,{travel,air,bass})=>{
      ctx.scale(w/span,w/span);ctx.translate(-left,-top);
      ctx.drawImage(paper,0,0);
      if(t===0||t<last||t-last>.35){
        falling.length=remaining.length=gusts.length=0;
        for(const b of sprays)b.bend=b.velocity=0;
        pending=null;last=nextDrop=t;
      }
      const dt=Math.min(.08,t-last);
      update(t,hits,travel,flow,air,bass);
      // Keep flowering pitch-specific, but let a gust dislodge just one
      // petal from anywhere in the tree. Visit every bough before repeating.
      const note=hits.at(-1);
      const gust=gusts.at(-1);
      if(gust&&note?.time===gust.time&&note.time>=nextDrop){
        if(!remaining.length)sprays.forEach((_,i)=>remaining.push(i));
        const seed=note.time*47+note.track*19+note.pitch;
        const index=Math.floor(random(seed)*remaining.length);
        const [branch]=remaining.splice(index,1);
        pending={branch,seed,gust,delay:.15+.19*random(seed+1)};
        nextDrop=note.time+1.05+.86*random(seed+2);
      }
      for(const [i,branch] of sprays.entries()){
        // The whole tree leans with the breeze. The twig in the note's
        // register catches the accent, and the finer tips rebound faster.
        const {u,flex}=branch;
        let swing=sample(u)/174;
        for(const g of gusts){
          const distance=Math.abs(g.pitch*(sprays.length-1)-i);
          const a=ageAt(g,t,u);
          if(a>0)swing+=1.7*g.force*sin((2.6+16*Math.abs(flex))*a)*Math.exp(-1.78*a-.53*distance);
        }
        // The hanging spray rotates opposite to the upright limbs.
        spring(branch,-flex*Math.tanh(swing),6+43*Math.abs(flex),dt);
      }
      for(const [i,branch] of sprays.entries()){
        const {x,y,flowers}=branch;
        // The forks on the two lower limbs carry their own lighter tips.
        const limb=sprays[branch.parent];
        const bend=limb?.bend||0;
        const px=limb?x-limb.x:0,py=limb?y-limb.y:0;
        const ax=x+px*(cos(bend)-1)-py*sin(bend),ay=y+py*(cos(bend)-1)+px*sin(bend);
        const angle=branch.bend+bend;
        ctx.save();ctx.translate(ax,ay);ctx.rotate(angle);ctx.translate(-x,-y);
        for(const [j,[cx,cy]] of flowers.entries()){
          const seed=i*101+j;
          let bloom=0;
          for(const hit of hits){
            const distance=Math.abs(hit.pitch*(sprays.length-1)-i);
            const a=t-hit.time-distance*.17-j*.024;
            if(a<=0)continue;
            bloom+=hit.power*(1-Math.exp(-a*8))*Math.exp(-a*1.7-distance*.91)*2.7;
          }
          const open=1-Math.exp(-bloom);
          const size=.39+.24*random(seed)+.52*open;
          ctx.save();ctx.translate(cx,cy);ctx.rotate(3*random(seed));
          ctx.scale(size,size*(.65+.4*random(seed+32)));
          ctx.fillStyle=washes[seed%3?0:1];
          for(let k=0;k<5;k++){
            ctx.rotate(tau/5);ctx.globalAlpha=.42+.25*random(seed+k)+open*.32;
            ctx.fill(petal);
          }
          ctx.restore();
        }
        ctx.drawImage(branch.tile,branch.l,branch.top);ctx.restore();
        if(pending?.branch===i&&ageAt(pending.gust,t,branch.u)>=pending.delay){
          const {seed}=pending;
          pending=null;
          // Pick a blossom inside the current crop, leaving space to drift.
          const points=flowers.map(([cx,cy])=>[
            (cx-x)*cos(angle)-(cy-y)*sin(angle),(cy-y)*cos(angle)+(cx-x)*sin(angle)
          ]);
          const visible=points.filter(([dx,dy])=>ax+dx>left+24&&ax+dx<left+span-24&&
            ay+dy>top&&ay+dy<top+span*360/w-50);
          const open=visible.filter(([dx])=>{
            const x=ax+dx+.6*sample(branch.u);
            return x>left&&x<left+span;
          });
          const pool=open.length?open:visible.length?visible:points;
          const [dx,dy]=pool[Math.floor(random(seed+3)*pool.length)];
          const slow=random(seed+4)<.42;
          const omega=branch.velocity+(limb?.velocity||0);
          const vx=limb?(limb.y-ay)*limb.velocity:0,vy=limb?(ax-limb.x)*limb.velocity:0;
          falling.push({x:ax+dx,y:ay+dy,start:t,vx:vx-dy*omega,vy:vy+dx*omega-50*random(seed+5),
            phase:tau*random(seed+6),tilt:tau*random(seed+10),rate:(slow?2.1:3.9)+2*random(seed+7),
            catchWind:(slow?1.42:1.04)+.25*random(seed+11),
            speed:slow?39+28*random(seed+8):92+57*random(seed+8),scale:.35+.36*random(seed+9)});
        }
      }
      ctx.drawImage(trunk,0,0);
      drift(t,dt);
      last=t;
    };
  }

  // The three photographs of Zhu Yunming's scroll overlap. Join them at
  // full resolution and exclude the edges of the mount above and below.
  function cursive(images){
    const strip=surface(3444,774),pen=strip.getContext('2d');
    pen.drawImage(images[2],0,-29);
    pen.drawImage(images[1],928,-29);
    pen.drawImage(images[0],1844,-29);
    const W=strip.width,H=strip.height,source=pen.getImageData(0,0,W,H).data;

    // Fibres sampled between two lines of the scroll.
    const paper=develop(surface(1200,600),(p,i,x,y)=>{
      const u=Math.abs(x%157-78),v=Math.abs(y%511-255);
      const grain=source[4*((222+v)*W+1755+u)+1]-176;
      const edge=((x-600)/600)**2+.65*((y-300)/300)**2;
      const tint=grain*.78-8*edge+1.8*sin(.014*x+.008*y)+1.3*cos(.017*y-.008*x);
      p[i]=240+tint;p[i+1]=230+tint;p[i+2]=208+tint;p[i+3]=255;
    });
    // Brush runs in the stitched scroll at half scale, from right to left.
    // Each list follows one gesture. The photograph supplies every ink edge.
    const runs=[
      [
        [1461,26,1464,37,1468,46],
        [1416,76,1411,92,1413,100,1417,92,1446,75,1481,51,1489,52,1496,62],
        [1459,80,1469,95],
        [1457,112,1476,106,1475,116,1481,122,1493,130,1495,139,1491,146,1475,153,1466,151,1457,143,1456,136,1463,130,1471,132,1477,139,1475,149,1469,158,1437,184,1420,201,1405,220,1404,230,1409,219,1436,194,1446,191,1460,192,1497,173,1510,173,1521,176,1523,185,1517,196,1505,204,1479,216,1459,232,1457,239,1470,246,1504,250],
        [1502,222,1490,225,1470,240,1459,254,1462,263,1473,274,1475,284,1470,291,1456,299,1446,298,1443,292,1446,283,1456,277,1476,271,1491,273,1504,280,1509,291,1507,303,1497,319,1443,359],
        [1416,379,1433,371,1467,373,1498,369,1503,373]
      ],[
        [1327,25,1343,112,1340,119,1325,109,1369,40,1375,42,1320,168],
        [1319,44,1325,56,1348,51],
        [1361,73,1380,66,1385,75,1379,82],[1365,80,1369,101,1387,93,1392,96,1386,105],
        [1354,140,1364,146,1381,143,1401,126,1395,142,1370,151,1314,225],
        [1359,172,1366,188,1376,189,1384,181,1387,163,1392,163,1413,170,1403,182,1370,204,1337,224,1339,234,1349,225,1355,226,1370,238,1369,247,1355,263,1337,271,1340,255,1354,233,1370,219,1379,216,1386,219,1384,230,1376,232,1368,229,1373,236,1360,253,1381,247,1361,268,1366,266,1379,276,1383,290,1380,302,1371,309,1363,309,1356,301,1355,294,1391,267],
        [1372,286,1384,283,1402,288,1408,296,1397,304,1355,317,1335,327,1334,338],
        [1327,284,1347,312,1377,381],
        [1322,351,1331,365],[1346,348,1355,361],[1379,334,1391,347],
        [1322,380,1334,396],[1349,378,1361,371,1370,377,1390,355,1397,355,1397,366,1406,372],[1353,379,1376,389,1376,383]
      ],[
        [1253,32,1237,73],[1294,35,1268,50,1265,60,1276,58,1266,77,1273,72,1291,68,1302,71,1307,80,1303,89,1292,96,1286,92,1280,81],
        [1254,94,1247,102,1244,96],[1267,123,1280,116,1282,125],
        [1255,140,1253,163,1262,153,1280,141,1290,139,1294,144,1291,151,1278,161,1269,162,1279,154,1286,156],
        [1228,162,1235,173,1253,183,1269,187,1282,187,1300,180,1316,166,1332,139],
        [1246,216,1277,202,1252,241,1276,216,1267,237,1247,276,1268,249,1280,241,1294,237,1302,239,1304,249,1298,261,1281,272,1275,272,1275,264,1282,257,1290,260,1285,269,1268,276,1232,278,1240,284,1260,290,1285,290,1299,286,1311,274],
        [1239,311,1250,323],[1271,319,1300,321,1282,350,1273,331,1277,342,1294,360,1294,366,1282,379,1293,384],
        [1231,338,1241,355],[1232,370,1245,385]
      ],[
        [1140,42,1141,103,1145,144],[1164,45,1155,85,1198,48,1189,33,1183,63,1175,125],
        [1162,88,1184,88,1158,121,1218,56,1222,47,1213,96,1213,108,1219,113,1195,134,1192,150],
        [1150,198,1170,184,1189,173,1217,175,1226,180,1219,186,1209,188,1195,181,1174,163,1171,148,1176,144,1183,149,1192,166,1202,200,1213,210],
        [1148,229,1158,241],[1168,235,1176,250],[1183,231,1200,256],
        [1211,224,1204,237,1173,270],[1175,267,1203,253,1164,298,1189,283,1203,278,1213,281,1218,290,1213,300,1208,302,1198,287],
        [1219,229,1202,241,1191,264,1176,343,1162,386,1156,387,1136,366],
        [1138,258,1150,273],[1138,289,1148,307]
      ],[
        [1057,37,1062,57],[1074,74,1080,98],[1053,82,1055,103,1064,118],
        [1086,39,1105,44,1110,52,1118,79,1114,86,1098,89,1086,82,1087,69,1093,62,1098,75],
        [1091,104,1098,117],[1033,157,1060,144,1096,129,1107,127,1085,151,1113,139,1085,171,1103,162,1085,184,1116,167,1084,197,1042,250],
        [1085,198,1094,210,1113,193,1128,188,1135,200],
        [1064,253,1049,278,1055,287],[1081,267,1078,291,1106,263,1099,243,1127,259,1103,323,1050,382,1068,358,1094,361,1134,379,1120,384],
        [1052,291,1064,309]
      ],
      [
        [986,25,977,47,979,62,990,46,1014,30,1017,35,1007,56,962,124,973,105,991,91,1016,80,1027,79,1034,84,1035,98,1028,108,1014,110,1003,107,1009,105,1008,94],
        [1041,116,1027,126,1006,133,984,135,964,130,944,121,929,101,915,72,917,66,930,67],
        [976,167,1002,154,1018,155,1022,158,1025,201,1021,222,1016,232,1001,232,981,224,982,209,1003,166,975,202,938,249,908,290],
        [992,180,1005,183,994,204,1014,201,993,221],
        [970,257,996,248,990,290],[1000,264,1013,274],
        [986,296,966,333,960,354,963,362,977,361,990,354,995,331,1022,337,1025,348,1022,358,1011,371,998,381,981,386]
      ],[
        [828,105,832,96,850,77,866,63,884,55,895,54,900,58,898,69,890,78,883,76,875,61],
        [874,34,871,71,868,181,868,248,862,287,847,314,821,348,820,354,854,337,881,318,879,312,862,297],
        [810,250,815,252,827,269,844,316,863,374,882,340,894,329,906,330,914,339,915,347,902,357]
      ],[
        [746,51,740,75,754,56,773,39,778,46,774,56,761,67],
        [762,29,767,62,773,91,770,102,753,113,730,119,715,119,704,115,701,110,707,101,722,93,737,92,774,100,819,113,826,118,819,122,786,136,759,151,742,168,727,198,736,181,744,184,748,201,765,171,777,152,786,146,795,160,814,167,821,177,819,191,805,205,797,205,798,184,802,168,786,193,773,196,776,186,786,183,803,189],
        [709,192,711,205],[718,217,729,233],[780,216,763,230,746,264],[775,234,793,244],[776,236,775,263,782,270,790,267],
        [747,281,726,322,748,306,719,354,706,393],[720,353,727,376,735,358,742,366,745,349,753,360],
        [759,308,762,330],[802,283,794,288,783,305,778,326,789,322,778,347,799,338,761,389],[799,296,807,308],[786,364,809,375,804,385]
      ],[
        [646,38,649,29,665,25,676,30,658,49,676,45,621,94,649,72,685,57,705,56,698,64,670,73,654,78,679,89,657,96,686,78,689,93,684,104,661,116,641,124,662,102],
        [677,61,672,111,664,166,663,244,667,301],[629,220,630,260,646,243,668,225,711,202,703,190],[690,163,694,185,693,246,688,253,672,254],[674,227,684,240],
        [630,307,634,317,646,319,602,384],[624,349,631,356,642,361,640,372,627,384,636,365,693,305,711,268,672,363,665,361,662,348,665,339,677,330,689,331,701,343,698,361,690,374,668,390]
      ],
      [
        [539,30,534,53,535,67,539,71,553,62,579,34,568,59,578,60,554,99,575,73,591,62,612,58,619,61,613,68,582,84,560,121,566,113,598,104],
        [595,104,591,137,587,155,578,159,569,155,567,145,574,132,582,127,586,140,599,145],
        [578,159,562,180,542,212,505,250],[532,223,539,247],
        [607,191,600,199,582,207,562,212,564,199,572,188,581,182,585,186,584,206,576,231,567,251,551,264],[577,234,613,252,607,255],
        [588,260,580,284,594,294],[588,263,594,314,605,332,578,328,552,338,539,345,519,346,517,312,520,346,542,331,592,307,552,351,565,348,556,364,571,363,576,370,572,380,560,388,540,377,548,378,561,363],
        [589,348,599,360]
      ],[
        [450,24,457,36,477,33,449,58,411,106,418,100,458,80,495,67,513,66,523,72,521,80,509,82,490,77,474,53,462,57,452,76,472,87,463,102,472,113,466,121,481,126],
        [472,127,460,144,461,151,476,157,462,155,446,165,423,170,400,202,387,202,413,166],
        [470,155,499,147,522,155,486,167,447,180,477,168,454,196,472,189,449,213,470,203,455,226,473,234,469,194,469,230,450,228,459,220,480,225],
        [447,252,466,267,457,275],[423,274,408,316,404,318],
        [421,275,448,267,483,260,508,265,512,270,501,278,471,281,438,290,438,302,471,278,451,305,463,300,453,317,470,313,432,347,476,322,447,354,482,335,439,387],[458,365,496,377,474,379]
      ],[
        [354,15,362,34],[388,46,315,77,308,74,305,61,308,48,322,32,330,28,338,34,342,80,344,148],
        [354,73,291,156],[330,123,348,118,413,140,416,144,390,138],
        [308,195,367,180],[339,188,336,172,341,168,380,176],[368,148,368,159,355,181],
        [360,195,337,210,352,203,340,227,365,211,357,261,342,251,339,241,348,239,368,247,369,255,334,287,313,300,278,301,316,299,342,284],
        [279,301,298,323,324,365,323,374,314,379,296,383,290,377,292,362,306,339,331,316,355,303,361,303,361,319,354,332,349,331,338,315,339,364,347,373,356,372,373,361,386,340,389,244,396,190]
      ],[
        [196,40,208,55],[208,56,189,88,193,95,208,86,218,95,222,109,217,144,209,160,206,145,210,119,221,101,243,86,263,83,272,87,279,103,276,114,268,119,261,114,253,91,254,54,260,32,247,59,241,92,247,188,244,263,239,314,234,373],
        [261,154,281,160]
      ]
    ];

    // Give each ink fibre a time along the nearest brush run. Keep the
    // first pass through a crossing, so returning strokes never cut holes
    // in an earlier one. Blanks in a dry stroke stay blank.
    const edges=[1518,1400,1308,1202,1129,1042,911,818,724,629,526,405,296,182];
    const gutter=94; // leave a break where the excerpt starts again
    function trace(){
      const radius=26,distance=new Uint16Array(W*H);
      for(let i=0;i<distance.length;i++){
        if(source[4*i+1]<159)distance[i]=radius*radius+1;
      }
      const when=new Uint16Array(W*H);
      let clock=1;
      const columns=runs.map((paths,i)=>{
        const start=clock;
        let lo=W,hi=0;
        for(const path of paths){
          let x=2*path[0],y=2*path[1]-29;
          for(let k=2;k<path.length;k+=2){
            const dx=2*path[k]-x,dy=2*path[k+1]-29-y;
            const length=Math.hypot(dx,dy),steps=Math.ceil(length/3);
            for(let j=0;j<=steps;j++){
              const cx=Math.round(x+dx*j/steps),cy=Math.round(y+dy*j/steps);
              lo=Math.min(lo,cx-radius);hi=Math.max(hi,cx+radius+1);
              // Slow down in pools of ink and fly across fine links.
              const at=cy*W+cx;
              const weight=clamp((160-source[4*at+1])/92);
              if(j)clock+=length/steps*(.21+.35*weight);
              for(let row=Math.max(0,cy-radius);row<=Math.min(H-1,cy+radius);row++){
                const dy2=(row-cy)**2;
                for(let d=-radius,p=row*W+cx-radius;d<=radius;d++,p++){
                  const r=dy2+d*d;
                  if(r>=distance[p])continue;
                  if(distance[p]<36&&clock-when[p]>30)continue;
                  // The centre of the nib arrives before its outer hairs.
                  distance[p]=r;
                  when[p]=Math.ceil(clock+Math.min(18,.064*r+(p%7)*.45));
                }
              }
            }
            x+=dx;y+=dy;
          }
          clock+=22; // lift
        }
        const end=clock;
        clock+=110; // carry the hand to the top of the next line
        const width=2*(edges[i]-edges[i+1])+(i===runs.length-1?gutter:0);
        return {start,end,lo,hi,right:2*edges[i],width};
      });
      for(const col of columns){
        const {start,end,lo,hi}=col;
        const dry=surface(hi-lo,H),dc=dry.getContext('2d');
        const frame=dc.createImageData(dry.width,H),p=frame.data;
        const pixels=[],times=[],tones=[];
        for(let y=0,j=0;y<H;y++){
          for(let x=lo,k=y*W+x;x<hi;x++,k++,j+=4){
            if(when[k]<start||when[k]>end)continue;
            const g=source[k*4+1],tone=(g-64)*.43;
            p[j]=31+tone;p[j+1]=29+tone;p[j+2]=25+tone;
            p[j+3]=255*clamp((159-g)/88);
            pixels.push(j);times.push(when[k]);tones.push(g);
          }
        }
        dc.putImageData(frame,0,0);
        col.dry=dry;col.pixels=Uint32Array.from(pixels);
        col.times=Uint16Array.from(times);col.tones=Uint8Array.from(tones);
      }
      return {columns,period:clock-1};
    }
    const {columns,period}=trace();
    // WebKit can defer drawImage until both wet columns have been painted.
    // Keep the current strokes and the preceding line's drying ink separate.
    const tipWidth=Math.max(...columns.map(c=>c.dry.width));
    const tips=Array.from({length:2},()=>{
      const brush=surface(tipWidth,H).getContext('2d');
      return {brush,frame:brush.createImageData(tipWidth,H)};
    });
    function write(col,time,beat,{brush,frame}){
      const {pixels,times,tones,dry}=col,p=frame.data;
      p.fill(0);
      for(let i=0;i<pixels.length;i++){
        const age=time-times[i];
        if(age<=0)continue;
        const j=pixels[i],row=Math.floor(j/(4*dry.width));
        const g=tones[i];
        const k=j+4*row*(tipWidth-dry.width);
        // Fresh ink is denser and cooler. Pressure darkens the fibres
        // at the nib without recolouring an entire character.
        const wet=clamp(1-age/225),load=beat*clamp(1-age/62);
        const tone=(g-64)*.43*(1-.54*wet);
        p[k]=31+tone-22*wet;p[k+1]=29+tone-14*wet;p[k+2]=25+tone-7*wet;
        p[k+3]=255*clamp((159-g)/88*(1+.3*wet+.48*load))*clamp(age/4);
      }
      brush.putImageData(frame,0,0);
      return brush.canvas;
    }

    // Hold the sheet while the brush descends. Ease the next column
    // into the writing area as the hand lifts. Travel stops in silence.
    const scale=.371,span=2*(edges[0]-edges.at(-1))+gutter;
    const origin=Math.max(165,Math.min(w*.34,w-475));
    let last=-1,scroll=0;
    return (t,flow,level,bands,hits,{beat,travel})=>{
      ctx.drawImage(paper,0,0,w,360);
      const distance=columns[6].start-1+travel*455;
      const time=distance%period+1,cycle=Math.floor(distance/period)*span;
      let index=0;
      while(columns[index+1]?.start<=time)index++;
      const col=columns[index],end=columns[index+1]?.start??period+1;
      const u=clamp((time-col.start)/(end-col.start));
      const turn=clamp((u-.35)/.65);
      const advance=col.width*(.3*u+.7*turn*turn*(3-2*turn));
      const target=cycle+advance-col.right,dt=t-last;
      if(t===0||dt<0||dt>.35)scroll=target;
      else scroll+=(target-scroll)*(1-Math.exp(-dt*9));
      last=t;
      ctx.translate(origin+(scroll-cycle)*scale,(360-H*scale)/2);
      ctx.scale(scale,scale);
      for(let n=0;n<columns.length;n++){
        const j=(index-n+columns.length)%columns.length,c=columns[j];
        const wrap=j>index;
        const x=c.lo+(wrap?span:0);
        if(origin+(scroll-cycle+x)*scale>w)break;
        const now=time+(wrap?period:0);
        const wet=tips[n]&&now<=c.end+225;
        ctx.drawImage(wet?write(c,now,beat,tips[n]):c.dry,x,0);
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

  const scenes={hills:moonrise,sail:gorge,koi:fish,bamboo:snow,plum:plumBlossom,cursive,silk:strings};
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
