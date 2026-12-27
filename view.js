// Units are metres. The origin is on the floor below the centre of the screen.
// The lens looks down -Z. All rows and columns are indexed from zero.
export function mountView(element, {rows, row, col, image, hue = 0}) {
  const makeCanvas = () => document.createElement('canvas')
  const canvas = makeCanvas()
  canvas.style.cssText='display:block;width:100%;height:100%;cursor:grab;touch-action:none;user-select:none'
  canvas.setAttribute('aria-hidden','true')
  element.appendChild(canvas)
  const g = canvas.getContext('2d',{alpha:false})
  const min=Math.min,max=Math.max,clamp=(v,l,h)=>max(l,min(h,v))
  const color=(l,s=81,h=27,a=1)=>'hsla('+(h+hue)+','+s+'%,'+l+'%,'+a+')'
  function gradient(c,x0,y0,x1,y1,stops){
    const paint=c.createLinearGradient(x0,y0,x1,y1)
    for(const [at,value] of stops) paint.addColorStop(at,value)
    return paint
  }
  // One curved leather backrest texture, projected individually for each chair.
  const seat=makeCanvas()
  seat.width=500;seat.height=640
  {
    const c=seat.getContext('2d'), path=()=>{
      c.beginPath();c.moveTo(16,640)
      c.bezierCurveTo(18,125,-21,14,84,8)
      c.bezierCurveTo(197,1,303,1,416,8)
      c.bezierCurveTo(521,14,482,125,484,640)
      c.closePath()
    }
    path()
    c.fillStyle=gradient(c,0,0,0,626,[[0,color(76,94)],[.014,color(57,97)],[.033,color(32,88)],[.074,color(11,72)],[.156,color(3,56)],[.165,color(6,48)],[.169,'#080605'],[.188,color(9,56)],[.235,color(5,37)],[.36,'#080606'],[1,'#020102']])
    c.fill()
    c.clip()
    c.fillStyle=gradient(c,0,0,500,0,[[0,'#000e'],[.045,'#0008'],[.14,'#0001'],[.5,'#0000'],[.86,'#0001'],[.96,'#0008'],[1,'#000f']])
    c.fillRect(0,0,500,640)
    c.lineWidth=2.5
    c.strokeStyle=gradient(c,0,0,0,285,[[0,color(63,86,33,.69)],[1,color(23,36,33,.05)]])
    path();c.stroke()
    for(const sign of [-1,1]){
      c.save()
      if(sign===1){c.translate(500,0);c.scale(-1,1)}
      for(let j=0;j<2;j++){
        c.beginPath()
        c.moveTo(92,7)
        c.bezierCurveTo(48,15,39,42,43,103)
        c.bezierCurveTo(45,128,50,150,50,570)
        c.strokeStyle=j?'#0008':color(58,71,24,.23)
        c.lineWidth=j?2:5;c.stroke()
        c.setLineDash([3,4]);c.lineWidth=1.4
      }
      c.restore()
    }
    c.beginPath();c.moveTo(20,110);c.quadraticCurveTo(250,98,480,110)
    c.strokeStyle='#020103';c.lineWidth=5;c.stroke()
    c.translate(0,5);c.setLineDash([4,4]);c.lineWidth=1.5;c.strokeStyle=color(47,52,31,.36);c.stroke()
    let seed=98
    function rand(){seed=seed*16807%2147483647;return seed/2147483647}
    for(let i=0;i<26000;i++){
      c.fillStyle=i%3?'#0002':'#ffe6bd0c';c.fillRect(500*rand(),220*rand(),rand()*3,.95)
    }
  }
  const film = new Image()
  // The screen is 2.5:1. Other shapes are centred on it, never stretched or cropped.
  const picture=makeCanvas()
  picture.width=0
  function mount(){
    const a=film.naturalWidth,b=film.naturalHeight
    if(!a||!b)return
    picture.width=1500;picture.height=600
    const c=picture.getContext('2d'),ratio=a/b/2.5
    c.fillStyle='#050405';c.fillRect(0,0,1500,600)
    const near=Math.abs(Math.log(ratio))<.1
    const w=near||ratio>1?1500:1500*ratio,h=near||ratio<1?600:600/ratio
    c.drawImage(film,(1500-w)/2,(600-h)/2,w,h)
  }
  const offset=.86,first=5.9,rise=.20, spacing=1.42
  const roomW=max(...rows)*offset*.5+.53, roomH=6.25, roomD=first+rows.length*spacing
  const sx=roomW*.815, sy=1.24, top=sy+sx*.8
  const eyeX=(col-(rows[row]-1)/2)*offset, eyeY=1.287+row*rise, eyeZ=first+row*spacing
  let W,H,ox,oy,fl,px,py,pz,cy,syaw,cp,sp
  let yaw=0,pitch=0
  function camera(x,y,z){
    const dx=x-px,dy=y-py,dz=pz-z
    const d=dx*syaw+dz*cy
    return [dx*cy-dz*syaw,dy*cp-d*sp,d*cp+dy*sp]
  }
  function project([x,y,d]){return [ox+x*fl/d,oy-y*fl/d]}
  function world(x,y,z){return project(camera(x,y,z))}
  function path(points){g.beginPath();for(const p of points) g.lineTo(...p);g.closePath()}
  function face(fill,...xyz) {
    const pts=xyz.map(p=>camera(...p))
    let prev=pts[pts.length-1]
    const outline=[]
    for(const p of pts){
      if((prev[2]>.08)!==(p[2]>.08)){
        const t=(.08-prev[2])/(p[2]-prev[2])
        outline.push(project([prev[0]+(p[0]-prev[0])*t,prev[1]+(p[1]-prev[1])*t,.08]))
      }
      if(p[2]>.08) outline.push(project(p))
      prev=p
    }
    if(outline.length<3) return
    path(outline);g.fillStyle=fill;g.fill()
  }
  function glow(x,y,r,paint) {
    if(r<1 || x+r<0||x-r>W||y+r<0||y-r>H)return
    const fog=g.createRadialGradient(x,y,0,x,y,r)
    fog.addColorStop(0,paint);fog.addColorStop(1,'transparent')
    g.fillStyle=fog;g.fillRect(x-r,y-r,r*2,r*2)
  }
  function room(){
    g.fillStyle='#050405';g.fillRect(0,0,W,H)
    const wall=(x,z,w,h,b,f)=>face(f,[x,b,z],[x,h,z],[x,h,z+w],[x,b,z+w])
    const across=(x,z,w,h,b,f)=>face(f,[x,b,z],[x,h,z],[x+w,h,z],[x+w,b,z])
    const level=(x,y,w,z,d,f)=>face(f,[x,y,z],[x+w,y,z],[x+w,y,z+d],[x,y,z+d])
    level(-roomW,roomH,roomW*2,0,roomD,color(2.5,28))
    for(let t=-roomW;t<roomW;t+=1.5) level(t,roomH,.024,0,roomD,'#010101')
    for(let t=0;t<roomD;t+=1.5) level(-roomW,roomH,roomW*2,t,.024,'#010101')
    across(-roomW,0,roomW*2,roomH,0,'#0d0908')
    glow(...world(0,3,0),fl*9/pz,color(42,93,29,.26))
    level(-roomW,-rise,2*roomW,0,first,color(3,18))
    for(let r=rows.length;r>=0;r--){
      const t=first+r*spacing-.8
      const h=r*rise
      level(-roomW,h,2*roomW,t,spacing,color(5,25))
      across(-roomW,t,2*roomW,h,h-rise,'#090708')
    }
    level(-sx-.35,.12,2*sx+.7,0,.84,color(6,39))
    across(-sx-.35,.84,2*sx+.7,.12,-rise,'#050405')
    across(-sx-.35,.84,2*sx+.7,.066,.042,color(24,89))
    for(const side of [-1,1]){
      const x=roomW*side
      wall(x,0,roomD,roomH,0,'#0a0808')
      for(let t=.08;t<roomD;t+=.112){
        const light=(1-t/(roomD*1.7))*6+Math.pow(Math.cos((t-.78)*Math.PI/2.67),8)*8
        wall(x,t,.067,roomH,1.16,color(light+1,52))
        wall(x,t,.011,roomH,1.16,color(2+light*1.65,64))
      }
      for(let t=.78;t<roomD;t+=2.67){
        for(const [w,c] of [[.42,color(42,98,25,.08)],[.19,color(55,98,30,.2)],[.086,color(64,98,29,.49)],[.045,color(78,99,33)],[.021,'#fffadc']]){
          wall(x,t-w/2,w,roomH-.04,1.22,c)
        }
        const lit=camera(x,3.5,t)
        if(lit[2]>.8){
          const [u,v]=project(lit),r=fl*.48/lit[2]
          g.save();g.translate(u,v);g.scale(1,7.8);glow(0,0,r,color(50,96,30,.24));g.restore()
        }
        if(t+1.9<roomD){
          const front=x-side*.38
          wall(front,t+1.09,.46,4.32,3.61,'#100e0f')
          across(x,t+1.55,front-x,4.32,3.61,'#050407')
          level(x,3.61,front-x,t+1.09,.46,'#080606')
          wall(front,t+1.12,.4,4.28,3.65,'#080707')
        }
      }
      for(let r=rows.length-1;r>=0;r--){
        let z=first+r*spacing-.8,y=r*rise
        level(x-side*.85,y,.85*side,z,.04,color(24,85))
        level(x-side*.55,y+.01,.22*side,z,.09,color(80,96))
        if(camera(x,y,z)[2]>1)glow(...world(x-side*.45,y,z),min(fl*.055,fl*.25/max(1,pz-z)),color(52,100,31,.54))
      }
    }
  }
  function screen(){
    const quad=(m)=>[world(-sx-m,top+m,0),world(sx+m,top+m,0),world(sx+m,sy-m,0),world(-sx-m,sy-m,0)]
    g.save()
    for(let step=1;step<=26;step++){
      const m=.048+(step/26)**2*.77,alpha=.035*(1-step/29)
      path(quad(m));g.fillStyle=color(56,96,28,alpha);g.fill()
    }
    path(quad(.052));g.fillStyle='#080404';g.fill()
    path(quad(0));g.clip()
    g.fillStyle=color(70,68);g.fillRect(0,0,W,H)
    if(picture.width){
      const a=picture.width,b=picture.height
      // Piecewise-affine projection of the film. Extend each triangle's clip
      // a fraction of a pixel to prevent seams from antialiased clip paths.
      function tri(p,q,r,u,v,du,dv){
        const e=(q[0]-p[0])/du,f=(q[1]-p[1])/du,h=(r[0]-p[0])/dv,i=(r[1]-p[1])/dv
        const cx=(p[0]+q[0]+r[0])/3,cy=(p[1]+q[1]+r[1])/3
        function expand(pt){
          const dx=pt[0]-cx,dy=pt[1]-cy,k=1+2.6/Math.hypot(dx,dy)
          return [cx+dx*k,cy+dy*k]
        }
        g.save()
        path([expand(p),expand(q),expand(r)]);g.clip()
        g.setTransform(e,f,h,i,p[0]-u*e-v*h,p[1]-u*f-v*i)
        g.drawImage(picture,0,0)
        g.restore()
      }
      const nx=5+Math.round(Math.abs(syaw)*34),ny=3+Math.round(Math.abs(sp)*15)
      const uv=(x,y)=>world((x/nx*2-1)*sx,top-(top-sy)*y/ny,0)
      for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
        const p=uv(x+1,y),q=uv(x,y+1)
        tri(uv(x,y),p,q,a*x/nx,b*y/ny,a/nx,b/ny)
        tri(uv(x+1,y+1),q,p,a*(x+1)/nx,b*(y+1)/ny,-a/nx,-b/ny)
      }
    }
    g.restore()
  }
  function audience(){
    for(let r=0;r<rows.length;r++){
      const y=r*rise+1.17,z=first+r*spacing+.14
      if(z>pz-.1) continue
      for(let j=0;j<rows[r];j++){
        const col=px<0 ? rows[r]-1-j : j
        const x=(col-(rows[r]-1)/2)*offset
        const w=.432
        if(camera(x,y,z)[2]<.07) continue
        const l=world(x-w,y,z),d=world(x+w,y,z),down=world(x,y-1.14,z)
        if(d[0]<-8||l[0]>W+8||min(d[1],l[1])>H) continue
        const tx=(d[0]-l[0])/500,ty=(d[1]-l[1])/500
        if(tx<=0||tx>W/90)continue
        const depth=.20,half=.372,base=r*rise
        const sd=x<px?1:-1,outer=x+sd*half
        const next=outer+sd*.065
        const front=z-.79
        const arm=base+.57
        const rim=base+.46
        const shade=gradient(g,...world(x,y,z-depth),...world(x,y-.56,z),[[0,color(24,72)],[.17,color(6,35)],[.27,color(2,20)],[.3,color(4,26)],[1,'#050507']])
        const armColor=gradient(g,...world(x,arm,front),...world(x,base,front),[[0,color(9,51)],[.06,color(3,35)],[.22,'#030303'],[1,'#050507']])
        face('#040303',[x-half,base,z],[x+half,base,z],[x+half+.16,base+.003,front],[x-half-.16,base+.003,front])
        face('#090707',[outer,base,z],[outer,arm,z],[outer,arm,front],[outer,base,front])
        face(color(6,34),[outer,arm,z],[next,arm,z],[next,arm,front+.05],[outer,arm,front+.05])
        face(armColor,[next,base,z],[next,arm,z],[next,arm,front+.05],[next,arm-.03,front],[next,base,front])
        face(shade,[outer,y-.15,z],[outer,y-.052,z-depth+.05],[outer,y-.115,z-depth],[outer,rim,z-depth-.06],[outer,rim,z])
        g.save()
        g.setTransform(tx,ty,(down[0]-(l[0]+d[0])/2)/640,(down[1]-(l[1]+d[1])/2)/640,l[0],l[1])
        g.drawImage(seat,0,0);g.restore()
      }
    }
  }
  function draw(progress){
    if(!(W&&H))return
    const k=(1-progress)**2*(1+1.8*progress)
    px=eyeX*(1-k); py=eyeY+(4.1-eyeY)*k; pz=eyeZ+(roomD-eyeZ)*k
    const turn=Math.atan2(-px,pz)*.9
    const tilt=.43*Math.atan2((sy+top)*.5-py,Math.hypot(px,pz))
    function angle(a,b){
      cy=Math.cos(a);syaw=Math.sin(a);cp=Math.cos(b);sp=Math.sin(b)
    }
    angle(turn,tilt);fl=1;ox=oy=0
    const corners=[world(-sx,top,0),world(sx,top,0),world(-sx,sy,0),world(sx,sy,0)]
    const xx=corners.map(p=>p[0]),yy=corners.map(p=>p[1])
    const t=row/max(1,rows.length-1)
    fl=min(W*((.865-.318*t)*(1-k)+.465*k)/(max(...xx)-min(...xx)), H*((.63-.21*t)*(1-k)+.36*k)/(max(...yy)-min(...yy)))
    ox=W*.5-fl*(max(...xx)+min(...xx))/2
    oy=H*((.4-.053*t)*(1-k)+.31*k)-fl*(max(...yy)+min(...yy))/2
    angle(turn+yaw,tilt+pitch)
    room();screen();audience()
    const vignette=g.createRadialGradient(W*.5,H*.48,min(W,H)*.29,W*.5,H*.48,Math.hypot(W,H)*.55)
    vignette.addColorStop(0,'#0000');vignette.addColorStop(.79,'#0002');vignette.addColorStop(1,'#000a')
    g.fillStyle=vignette;g.fillRect(0,0,W,H)
  }
  let frame=0,drag=null,start=null,active=true
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches
  function schedule(){
    if(!frame&&active)frame=requestAnimationFrame(t=>{
      frame=0
      if(start===null)start=t
      const progress=reduce?1:clamp((t-start)/1400,0,1)
      draw(progress)
      if(progress<1)schedule()
    })
  }
  function resize(){
    const dpr=min(window.devicePixelRatio||1,2,1750/max(1,element.clientWidth))
    W=canvas.width=Math.round(element.clientWidth*dpr)
    H=canvas.height=Math.round(element.clientHeight*dpr)
    schedule()
  }
  canvas.onpointerdown=e=>{
    if(drag)return
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch}
    canvas.style.cursor='grabbing'
  }
  canvas.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return
    yaw=clamp(drag.yaw+(drag.x-e.clientX)/canvas.clientWidth*1.32,-.5,.5)
    pitch=clamp(drag.pitch+(e.clientY-drag.y)/canvas.clientHeight*.79,-.32,.32)
    schedule()
  }
  canvas.onlostpointercapture=()=>{drag=null;canvas.style.cursor='grab'}
  canvas.ondblclick=()=>{yaw=pitch=0;schedule()}
  const observer=new ResizeObserver(resize)
  observer.observe(element)
  film.onload=()=>{mount();schedule()}
  film.src=image
  resize()
  return ()=>{active=false;film.onload=null;observer.disconnect();cancelAnimationFrame(frame);canvas.remove()}
}
