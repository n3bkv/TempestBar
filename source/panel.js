"use strict";
// The app and the standalone preview share this renderer. All variable text is escaped.
function escapeXML(v) {
    return String(v).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[m]));
}
const ink="#F6FAFF", muted="#A7BDCE", blue="#60C8FF", amber="#FFD071", baseFill="#121D2A";
function textAt(x,y,value,size=12,color=ink,weight=400,anchor="start"){
    return '<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+weight+'" fill="'+color+'" text-anchor="'+anchor+'">'+escapeXML(value)+'</text>';
}
function box(x,y,w,h,r,fill,other="") {
    return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+(fill==="transparent"?'#121D2A':fill)+'" '+(fill==="transparent"?'fill-opacity="0" ':"")+other+'/>';
}
function pathMark(d,color,width=1.7) {
    return '<path d="'+d+'" stroke="'+color+'" stroke-width="'+width+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
}
const shapes={
 humidity:"M12 2 C10 6 5 10 5 14 A7 7 0 0 0 19 14 C19 10 14 6 12 2Z M8 14 Q8 17 11 18",
 wind:"M2 8H13 A3 3 0 1 0 10 5 M2 12H19 A3 3 0 1 0 16 9 M4 16H13 A3 3 0 1 1 10 19",
 pressure:"M3 18A10 10 0 1 1 21 18 M12 15L18 8 M10 15 A2 2 0 1 0 14 15A2 2 0 1 0 10 15",
 temp:"M9 14V5A3 3 0 0 1 15 5V14A5 5 0 1 1 9 14Z M12 9V18 M18 6H21 M18 10H20",
 sun:"M6 12A6 6 0 1 1 18 12A6 6 0 1 1 6 12Z M12 1V3M12 21V23M1 12H3M21 12H23M4 4L5.6 5.6M18.4 18.4L20 20M4 20L5.6 18.4M18.4 5.6L20 4",
 moon:"M20 16A10 10 0 0 1 9 3A9.5 9.5 0 1 0 20 16Z",
 rain:"M6 15A4 4 0 0 1 6 7A6 6 0 0 1 17.6 8A3.5 3.5 0 0 1 18 15H6 M7 18L6 21M12 18L11 21M17 18L16 21",
 strikes:"M14 2L4 14H11L10 22L20 9H13Z",
 dir:"M12 2L21 21L12 17L3 21Z",
 solar:"M12 2V5 M3 6L6 9 M18 9L21 6 M7 15A5 5 0 1 1 17 15 M2 15H22 M6 19H18 M9 22H15",
 lux:"M9 17H15L16 14A7 7 0 1 0 8 14Z M10 21H14",
 refresh:"M20 10A8.5 8.5 0 1 0 19 17 M20 4V10H14",
 settings:"M9 3L9.5 1.8H14.5L15 4.2L17 5.4L19.4 4.7L22 9L20 10.7V13.3L22 15L19.4 19.3L17 18.6L15 19.8L14.5 22.2H9.5L9 19.8L7 18.6L4.6 19.3L2 15L4 13.3V10.7L2 9L4.6 4.7L7 5.4L9 4.2Z M8.4 12A3.6 3.6 0 1 0 15.6 12A3.6 3.6 0 1 0 8.4 12",
 down:"M6 9L12 15L18 9"
};
function glyph(key,x,y,size,c) {
    const name=({today:"rain",yesterday:"rain",wet:"humidity",dew:"temp",feels:"temp",uv:"sun"})[key]||key;
    return '<g transform="translate('+x+' '+y+') scale('+size/24+')">'+pathMark(shapes[name],c,size>30?1.45:1.8)+'</g>';
}
function action(name,label,contents) {
    return '<g role="button" tabindex="0" aria-label="'+escapeXML(label)+'" data-cmd="'+name+'"><title>'+escapeXML(label)+'</title>'+contents+'</g>';
}
function plot(c){
    const points=c.samples.filter(p=>Number.isFinite(p[1]));
    if(!points.length) return pathMark("M12 85H162","#334655",1);
    let low=Infinity, high=-Infinity;
    for(const p of points) {low=Math.min(low,p[1]);high=Math.max(high,p[1]);}
    if(["wind","rain","strikes","today","yesterday"].includes(c.key)) low=0;
    const span=high-low, width=150, start=c.start, range=Math.max(1,c.end-start);
    // Keep a local low and high per pixel to preserve peaks in the 24-hour view.
    let runs=[], group=[], last=-Infinity, lastPixel=-1, bucket=[];
    function flush() {
        if (!bucket.length) return;
        let a=bucket[0],b=a;
        for(const q of bucket) { if(q[1]<a[1])a=q; if(q[1]>b[1])b=q; }
        if(a[0]>b[0]) [a,b]=[b,a];
        group.push(a);
        if(b!==a)group.push(b);
        bucket=[];
    }
    function split(){flush();if(group.length)runs.push(group);group=[];}
    for(const [t,value] of c.samples) {
        if(!Number.isFinite(value)) {split();continue;}
        if(t-last>c.gap) split();
        const x=12+width*Math.max(0,Math.min(1,(t-start)/range));
        const y=span?93-23*(value-low)/span:high===0?92:82;
        if(Math.floor(x)!==lastPixel) flush();
        bucket.push([x,y]);lastPixel=Math.floor(x);last=t;
    }
    flush();
    const lastPoint=points[points.length-1];
    const tip=[12+width*Math.max(0,Math.min(1,(lastPoint[0]-start)/range)),span?93-23*(lastPoint[1]-low)/span:high===0?92:82];
    if(group.length) {group.push(tip);runs.push(group);}
    let result="";
    for(const run of runs) {
        const d="M"+run.map(p=>p.map(v=>v.toFixed(1)).join(" ")).join("L");
        result+='<path fill="url(#blueFade)" d="'+d+"V99H"+run[0][0].toFixed(1)+'Z"/>'+pathMark(d,blue,1.55);
        if(run.length===1)result+='<circle r="1.6" fill="'+blue+'" cx="'+run[0][0]+'" cy="'+run[0][1]+'"/>';
    }
    return result+'<circle r="2.25" fill="#9ee5ff" cx="'+tip[0]+'" cy="'+tip[1]+'"/>';
}
function dial(dir) {
    if(dir===null)return "";
    let ticks="";
    for(let i=0;i<16;i++)ticks+='<g transform="rotate('+i*22.5+')">'+pathMark("M0 -28V"+(i%4?-25:-23),"#7d99b1",1.3)+'</g>';
    return '<g transform="translate(128 62)"><circle r="29" stroke="#476275" fill="#142435"/>'+ticks+
        '<g transform="rotate('+dir+')"><path d="M0 -21L6 4L0 1L-6 4Z" fill="'+blue+'"/><path d="M0 18L-5 5L0 3L5 5Z" fill="#91a9b9"/></g><circle r="2.3" fill="white"/></g>';
}
function tile(c,i,d) {
    const x=12+(i%2)*182, y=3+Math.floor(i/2)*110;
    const partial=c.note.startsWith("Partial");
    let str='<g transform="translate('+x+' '+y+')"><title>'+escapeXML(c.label+" · "+c.value+" "+c.unit+" "+c.note)+'</title>';
    str+=box(0,0,174,102,13,"#1E2E3E",'stroke="#2a3d50" stroke-width=".75"');
    str+=glyph(c.key,11,10,14,"#94c3e0")+textAt(30,21,c.label.toUpperCase(),10.2,"#BBD0E0",600);
    const vsize=c.value.length+c.unit.length>11?16:c.value.length>7?17:21;
    str+='<text x="12" y="47" font-size="'+vsize+'" font-weight="600" fill="'+ink+'">'+escapeXML(c.value)+
        '<tspan font-size="14" fill="#D0DEEA" font-weight="500">'+(c.unit==="%"||c.unit.startsWith("°")?"":"&#160;")+escapeXML(c.unit)+'</tspan></text>';
    str+=textAt(12,62,c.note,11,partial?amber:muted);
    str+=c.key==="dir"?dial(d.dir):plot(c);
    return str+'</g>';
}
function svgSection(height,content,fill=baseFill) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 '+height+'" width="380" height="'+height+'" font-family="-apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif">'+box(0,0,380,height,0,fill)+content+'</svg>';
}
function renderPanel(d) {
    const live=d.state==="Live", sample=!!d.demo, color=sample?amber:live?"#65E6B7":amber;
    const title=Array.from(d.name);
    const displayName=title.length>19?title.slice(0,18).join("")+"…":d.name;
    let top='<defs><linearGradient id="sky" x2="1" y2=".85"><stop stop-color="#234963"/><stop offset="1" stop-color="#121d2a"/></linearGradient></defs>';
    top+=box(0,0,380,182,0,"url(#sky)");
    top+=action("settings","Station and display settings",box(9,6,278,47,8,"transparent")+
      textAt(17,25,displayName,title.length>17?15:17,ink,600)+
      textAt(17,43,sample?"Sample data · Offline preview":d.sn && d.sn!==d.name?d.sn:"UDP "+d.port,11.5,"#bcd1e2"));
    top+=action("refresh","Read pending packets and refresh",box(294,11,32,32,10,"#2B455A")+glyph("refresh",301,18,18,ink));
    top+=action("settings","Settings and stations",box(333,11,32,32,10,"#2B455A")+glyph("settings",340,18,18,ink));
    let cards="",h=770;
    if(live) {
        top+=glyph(d.symbol,19,64,58,d.symbol==="sun"?amber:"#99D8FF");
        top+=textAt(87,91,d.temp+d.unit,(d.temp.length>4?24:30),ink,600)+textAt(88,114,"Feels like "+d.feels+d.unit,12.5,"#C5D8E6");
        top+=textAt(362,85,d.sky,15,ink,600,"end")+textAt(362,108,"Gust "+d.gust,13,"#B6DDF4",500,"end");
        top+=textAt(17,155,"Trends",13,ink,600)+textAt(70,155,d.count+" reports",11.5,muted);
        top+=box(206,135,161,29,9,"#0E1A26");
        [1,6,24].forEach((hours,i)=>{
           const x=209+i*53;
           top+=action(String(hours),"Show "+hours+" hour trends",box(x,138,49,23,7,d.hours===hours?"#365d77":"transparent")+textAt(x+24.5,154,hours+"h",12,ink,550,"middle"));
        });
        cards='<defs><linearGradient id="blueFade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#52bafa" stop-opacity=".34"/><stop offset="1" stop-color="#52bafa" stop-opacity=".015"/></linearGradient></defs>'+
             d.cards.map((c,i)=>tile(c,i,d)).join("");
    } else {
        top+=glyph("wind",18,69,53,blue)+textAt(87,91,d.state,20,ink,600);
        top+=textAt(87,113,d.state==="Stale"?"Last report "+d.age:d.state==="UDP error"?"Check Network in settings":d.sn?"Waiting for a fresh observation":"Select a sensor in settings",12,muted);
        top+=action("settings","Open station settings",box(16,133,348,34,9,"#345D79")+textAt(190,155,"Stations and settings",13,ink,600,"middle"));
        cards+=textAt(190,48,d.rows.length?d.rows.length+" sensor"+(d.rows.length===1?"":"s")+" detected":"Listening on UDP "+d.port,14,ink,550,"middle");
        cards+=textAt(190,75,"Reports usually arrive once a minute.",12,muted,400,"middle");
        cards+=action("demo","View example data",box(82,97,216,36,9,"#243D53")+textAt(190,120,"Preview sample dashboard",13,blue,550,"middle"));
        h=175;
    }
    const status=sample?"Sample data":live?"Updated "+d.age:d.state;
    const footer='<circle cx="19" cy="18" r="3.4" fill="'+color+'"/>'+textAt(29,22,status,11.5,sample?amber:muted,500)+
      action("configure","Menu bar readings",box(183,2,84,31,7,"#263d50")+textAt(225,22,"Menu bar",12,blue,550,"middle"))+
      action(sample?"demo":"settings",sample?"Leave preview":"Open settings",box(270,1,104,32,4,"transparent")+textAt(363,22,sample?"Exit preview":"Settings",12,blue,500,"end"));
    return {top:svgSection(174,top),cards:svgSection(h,cards),footer:svgSection(36,footer),state:d.state,station:d.sn,mode:sample};
}
// Deterministic sample data is fed only to the preview. It never touches the UDP cache.
function example(hours,opt,barOnly=false) {
    const now=+new Date(2026,6,18,15,45,0)/1000, raw=[];
    const start=limits(now).yesterday;
    let seed=641023;
    const rand=()=>((seed=(seed*16807)%2147483647)/2147483647);
    for(let t=start+60;t<=now;t+=60) {
        const i=(now-t)/60, a=i/60;
        const sun=Math.max(0,Math.cos((a-3.25)*Math.PI/13));
        const temp=25+5.3*Math.cos((a-1)*Math.PI/12)+0.25*Math.sin(i/20)+0.13*(rand()-0.5);
        const light=sun*(1-0.52*Math.exp(-(((i-177)/26)**2)))*(0.97+rand()*0.03);
        const avg=Math.max(0.15,1.9+0.85*Math.cos(i/22)+1.4*(rand()-0.5));
        raw.push([t,0.4,avg,avg+2.3,339,3,1017.8+1.1*Math.sin(i/93)+0.08*rand(),temp,
           71-5*Math.sin(i/74)+rand(),Math.round(85000*light),6.4*light,790*light,
           (i>=143 && i<151)?0.24:i>=1350 && i<1378?0.315:0,0,34,(i>=39 && i<=42)?2:0,2.6,1]);
    }
    if (barOnly) {
        const row=raw[raw.length-1],r=details(row),data=raw.map(a=>({time:a[0],rain:a[12],strikes:a[15],interval:a[17]}));
        const {today,yesterday}=limits(now);
        const totals={today:total(data,"rain",today,now,true),yesterday:total(data,"rain",yesterday,today,false),
            strikes:total(data,"strikes",now-3600,now,true)};
        return Object.keys(barNames).map(k=>barValue(k,{...r,avg:r.wind,battery:row[16]},opt,2.7,totals));
    }
    return buildDashboard({name:"Backyard",sn:"ST-DEMO0001",rows:[],port:50222,hours,state:"Live",demo:true,age:"just now"},raw,now,opt);
}
function panelJSON(now,opt,hours,error,port,demo,editing=false) {
    if (editing) return JSON.stringify({editor:editorData(now,opt,error||demo)});
    return JSON.stringify(renderPanel(demo?example(hours,opt):dashboard(now,opt,hours,error,port)));
}
