// Executed in Apple's JavaScriptCore. Only JSON.parse sees network data.
"use strict";
var stations = new Map();
var selected = "";
function resetWeather(sn) {
    selected = typeof sn === "string" ? sn : "";
    stations.clear();
}
function selectSensor(sn) { selected = sn; }
function valid(n, bottom, top) {
    return Number.isFinite(n) && n >= bottom && n <= top;
}
function measurement(value, low, high) {
    return valid(value, low, high) ? value : null;
}
function receive(text, ip, now) {
    let p;
    try { p = JSON.parse(text); } catch (_) { return false; }
    if (!p || typeof p.serial_number !== "string" ||
        !/^ST-[A-Z0-9]{4,20}$/i.test(p.serial_number)) return false;
    const sn = p.serial_number.toUpperCase();
    let report, rapid;
    const incoming = [];
    if (p.type === "obs_st" && Array.isArray(p.obs)) {
        for (const row of p.obs) {
            if (!Array.isArray(row) || row.length < 8 ||
                !valid(row[0], 1, now + 120)) continue;
            const temp = measurement(row[7], -100, 100);
            const gust = measurement(row[3], 0, 200);
            if (temp === null && gust === null && !(row[7]===null && row[3]===null &&
                [row[2],row[6],row[8],row[9],row[10],row[11],row[12],row[15],row[16]].some(Number.isFinite))) continue;
            const candidate = {time: row[0], temp, gust, battery:measurement(row[16],0,10), avg: measurement(row[2], 0, 200),
                      dir:measurement(row[4],0,360), pressure:measurement(row[6],200,1150),
                      humidity:measurement(row[8],0,100), lux:measurement(row[9],0,500000),
                      uv:measurement(row[10],0,99), solar:measurement(row[11],0,3000),
                      rain:measurement(row[12],0,500), type:measurement(row[13],0,3),
                      distance:measurement(row[14],0,500), strikes:Number.isInteger(row[15]) ? measurement(row[15],0,99999) : null,
                      interval: measurement(row[17], 1, 60) || 1};
            if (!report || report.time < candidate.time) report = candidate;
            incoming.push(row);
        }
        if (!report) return false;
    } else if (p.type === "rapid_wind" && Array.isArray(p.ob) &&
               valid(p.ob[0], 1, now + 120) && valid(p.ob[1], 0, 200)) {
        rapid = {time: p.ob[0], speed: p.ob[1]};
    } else if (p.type !== "device_status" || !valid(p.timestamp, 1, now + 120)) {
        return false;
    }
    // Bound the discovery list and keep the user's chosen device even when offline.
    if (!stations.has(sn) && stations.size >= 64) {
        let oldest;
        for (const s of stations.values()) {
            if (s.sn !== selected && (!oldest || s.seen < oldest.seen)) oldest = s;
        }
        if (oldest) stations.delete(oldest.sn);
    }
    const s = stations.get(sn) || {sn, hub:"", ip:""};
    if (incoming.length) remember(sn,incoming,now);
    if (report && (!s.report || report.time > s.report.time)) s.report = report;
    if (rapid && (!s.rapid || rapid.time > s.rapid.time)) s.rapid = rapid;
    s.seen = now;
    s.ip = ip;
    if (typeof p.hub_sn === "string" && /^HB-[A-Z0-9]{4,20}$/i.test(p.hub_sn))
        s.hub = p.hub_sn.toUpperCase();
    stations.set(sn, s);
    return true;
}
function elapsed(delta) {
    const sec = Math.max(0, Math.floor(delta));
    if (sec < 60) return sec + "s ago";
    if (sec < 3600) return Math.floor(sec/60) + " min ago";
    if (sec < 86400) return Math.floor(sec/3600) + " hr ago";
    return Math.floor(sec/86400) + " d ago";
}
// Stable identifiers are stored in preferences in the user's chosen order.
const barNames = Object.freeze({
    temp:"Temperature", humidity:"Humidity", wind:"Average wind", gust:"Wind gust",
    rapid:"Latest wind", dir:"Wind direction", pressure:"Pressure", dew:"Dew point",
    feels:"Feels like", wet:"Wet bulb", uv:"UV index", solar:"Solar radiation",
    lux:"Brightness", strikes:"Lightning · 1h", today:"Rain today", yesterday:"Rain yesterday",
    rain:"Rain rate", battery:"Sensor voltage"
});
function barKeys(opt) {
    const legacy=[...(opt.showTemp===false?[]:["temp"]),...(opt.showGust===false?[]:["gust"])];
    if(!Array.isArray(opt.barFields))return legacy;
    const keys=[...new Set(opt.barFields.filter(k=>typeof k==="string" && Object.prototype.hasOwnProperty.call(barNames,k)))];
    return keys.length===0 && opt.barFields.length ? legacy : keys.slice(0,4);
}
function savedBarSettings(message) {
    try {
        const cfg=JSON.parse(message.slice(5));
        if(!message.startsWith("save:") || typeof cfg.compact!=="boolean" ||
           typeof cfg.showLogo!=="boolean" || !Array.isArray(cfg.barFields) ||
           JSON.stringify(barKeys(cfg))!==JSON.stringify(cfg.barFields))return null;
        return {barFields:cfg.barFields, showLogo:cfg.showLogo, compact:cfg.compact};
    } catch(_){return null;}
}
function numberForRain(v,c) {
    if(v===null)return "–";
    if(v>0 && v<(c?0.1:0.254))return c?"<0.1":"<0.01";
    return (v/(c?1:25.4)).toFixed(c?1:2);
}
function windScale(unit){
    const scales={"mph":3600/1609.344,"m/s":1,"kt":3600/1852,"km/h":3.6};
    return Object.prototype.hasOwnProperty.call(scales,unit)?scales[unit]:scales.mph;
}
// Total fields use the same local-day boundaries and coverage logic as the cards.
// Keep current readings inexpensive even with two days of observations per sensor.
let barTotalsCache=null;
function barTotals(sn, now, latest) {
    const map=historyBySensor.get(sn);
    const bounds=limits(now);
    if(!barTotalsCache || barTotalsCache.map!==map || barTotalsCache.size!==(map && map.size)
       || barTotalsCache.latest!==latest || barTotalsCache.day!==bounds.today ||
       barTotalsCache.second!==Math.floor(now)) {
        const rows=[];
        if(map) for(const v of map.values()) if(v[0]<=latest)
            rows.push({time:v[0],interval:measurement(v[17],1,60)||1,
                rain:measurement(v[12],0,500),strikes:Number.isInteger(v[15])?measurement(v[15],0,99999):null});
        rows.sort((a,b)=>a.time-b.time);
        barTotalsCache={map,size:map && map.size,second:Math.floor(now),day:bounds.today,latest,
            today:total(rows,"rain",bounds.today,now,true),
            yesterday:total(rows,"rain",bounds.yesterday,bounds.today,false),
            strikes:total(rows,"strikes",now-3600,now,true)};
    }
    return barTotalsCache;
}
function barValue(key,r,opt,rapid,totals) {
    const c=!!opt.celsius, digs=opt.tenths?1:0, wind=opt.wind||"mph";
    const fmt=(v,n=digs,m=1)=>Number.isFinite(v)?(v*m).toFixed(n):"–";
    const temp=v=>Number.isFinite(v)?fmt(c?v:v*1.8+32):"–";
    const make=(prefix,num,unit="",short=prefix,tail="",partial=false)=>{
        const val=num+(partial?"*":"");
        const normal=(prefix?prefix+" ":"")+val+unit;
        const compact=short+val+tail;
        const detail=num==="–"?"unavailable":num+unit+(partial?" (partial)":"");
        return {key,label:barNames[key],normal,compact,detail};
    };
    switch(key) {
    case "temp":case "feels":case "dew":case "wet":{
        const code={temp:"",feels:"FL",dew:"DP",wet:"WB"}[key];
        const val=key==="temp"?r.temp:key==="feels"?feels(r.temp,r.humidity,r.avg):
            key==="dew"?dew(r.temp,r.humidity):wet(r.temp,r.humidity,r.pressure);
        return make(code,temp(val),c?"°C":"°F",code,"°");
    }
    case "wind":case "gust":case "rapid":{
        const code={wind:"W",gust:"G",rapid:"Now"}[key];
        return make(code,fmt(key==="rapid"?rapid:key==="wind"?r.avg:r.gust,digs,windScale(wind))," "+wind,code);
    }
    case "dir":return make("",compass(r.dir));
    case "pressure":return make("",fmt(r.pressure,c?1:2,c?1:0.029529983),c?" hPa":" inHg","P");
    case "humidity":return make("",fmt(r.humidity),"%","","%");
    case "uv":return make("UV",fmt(r.uv,1));
    case "solar":return make("",fmt(r.solar,0)," W/m²","S");
    case "lux":return make("",fmt(r.lux,0)," lux","L");
    case "battery":return make("",fmt(r.battery,2)," V","","V");
    case "rain":return make("",numberForRain(r.rain,c),c?" mm/min":" in/min","Rate");
    case "today":case "yesterday":{
        const t=totals[key],current=key==="today";
        return make(current?"Rain":"Yday",numberForRain(t.value,c),c?" mm":" in",current?"R":"Y","",t.value!==null && t.partial);
    }
    case "strikes":{
        const t=totals.strikes;
        return make("⚡",fmt(t.value,0),"/h","⚡","",t.value!==null && t.partial);
    }
    }
}
function currentBarValues(keys,s,now,opt) {
    const r=s && s.report;
    const rapid=s && s.rapid && now-s.rapid.time<=15 && s.rapid.time-now<=120?s.rapid.speed:null;
    const totals=keys.some(k=>["today","yesterday","strikes"].includes(k))?barTotals(selected,now,r?r.time:0):null;
    return keys.map(k=>barValue(k,r||{},opt,rapid,totals));
}
function editorData(now,opt,sample=false) {
    const keys=Object.keys(barNames);
    const s=stations.get(selected), r=s && s.report;
    const useExample=sample || !r || now-r.time>Math.max(180,r.interval*150) || r.time-now>120;
    const values=useExample ? example(6,opt,true) : currentBarValues(keys,s,now,opt);
    return {keys:barKeys(opt),logo:opt.showLogo!==false,compact:!!opt.compact,values,sample:useExample};
}

function snapshot(now, opt, networkError = false) {
    const result = readings(now, opt);
    result.logo = opt.showLogo !== false;
    const keys=barKeys(opt);
    const s=stations.get(selected);
    if (!networkError && keys.length && (result.hasFreshReport ||
        (keys.length===1 && keys[0]==="rapid" && s && s.rapid && now-s.rapid.time<=15))) {
        const items=currentBarValues(keys,s,now,opt);
        result.title=items.map(x=>opt.compact?x.compact:x.normal).join("  ");
        result.barInfo=items.map(x=>x.label+"   "+x.detail);
    }
    if (keys.length===0) {
        // Keep a menu target when every reading and the icon are hidden.
        result.title = result.logo ? "" : "…";
    } else if (networkError) {
        result.title = "UDP error";
    }
    return result;
}
function readings(now, opt) {
    const rows = [];
    const names = opt.names || {};
    for (const s of stations.values()) {
        if (s.sn !== selected && now - s.seen > 1800) continue;
        let label = [names[s.sn], s.sn, s.hub, s.ip].filter(Boolean).join("   ·   ");
        if (now - s.seen > 180) label += "   (" + elapsed(now - s.seen) + ")";
        rows.push({sn:s.sn, label});
    }
    rows.sort((a,b) => a.sn.localeCompare(b.sn));
    const result = {rows, title:"Tempest", info:[], heading:"TempestBar"};
    if (!selected) {
        result.title = rows.length ? "Choose station" : "Tempest";
        result.info.push(rows.length ? "Choose the sensor to display below." : "Listening for Tempest sensors…");
        return result;
    }
    const s = stations.get(selected);
    result.heading = names[selected] ? names[selected] + "   ·   " + selected : selected;
    const r = s && s.report;
    const units = opt.wind === "km/h" ? "km/h" : opt.wind === "m/s" ? "m/s" :
                  opt.wind === "kt" ? "kt" : "mph";
    const factor = {"km/h":3.6, "mph":3600/1609.344, "m/s":1, "kt":3600/1852}[units];
    const speed = v => v === null ? "–" : (v * factor).toFixed(opt.tenths ? 1 : 0);
    const tempUnit = opt.celsius ? "°C" : "°F";
    if (!r) {
        result.title = "Waiting…";
        result.info.push(s ? "Waiting for the first temperature and gust report." : "Waiting for the selected sensor.");
    } else if (now-r.time > Math.max(180, r.interval*150) || r.time-now > 120) {
        result.title = "Stale";
        result.info.push("No fresh report   ·   Last observation " + elapsed(now-r.time));
    } else {
        const t = r.temp === null ? "–" : (opt.celsius ? r.temp : r.temp*1.8+32).toFixed(opt.tenths ? 1 : 0);
        const g = speed(r.gust);
        result.hasFreshReport = true;
        result.info.push("Temperature   " + (r.temp === null ? "unavailable" : t + tempUnit));
        result.info.push("Gust   " + (r.gust === null ? "unavailable" : g + " " + units) +
                         "   ·   " + r.interval + " min report");
        if (r.avg !== null) result.info.push("Average wind   " + speed(r.avg) + " " + units);
        result.info.push("Observed " + elapsed(now-r.time));
    }
    if (s && s.rapid && now - s.rapid.time <= 15)
        result.info.push("Latest wind sample   " + speed(s.rapid.speed) + " " + units);
    return result;
}

// The cache stores normalized station observations. It never sets the live value.
// Use local calendar boundaries to keep yesterday correct through DST changes.
var historyBySensor = new Map();
var historyDirty = false;
function remember(sn,rows,now) {
    let map = historyBySensor.get(sn);
    if (!map) {
        if (historyBySensor.size >= 8) {
            const drop = [...historyBySensor.keys()].find(k=>k!==selected);
            historyBySensor.delete(drop);
        }
        map = new Map();
    }
    const cutoff = now - 50*3600;
    for (const item of rows) {
        if (!Array.isArray(item) || item.length<8 || !valid(item[0],cutoff,now+120)) continue;
        const key=item[0];
        if (map.has(key)) continue;
        const row=item.slice(0,18).map(v=>Number.isFinite(v)?v:null);
        row[0]=key;
        map.set(key,row);
        historyDirty=true;
    }
    for(const t of map.keys()) if(t<cutoff || t>now+120) map.delete(t);
    while(map.size>3200) map.delete(map.keys().next().value);
    historyBySensor.delete(sn);
    historyBySensor.set(sn,map);
}
function historyJSON() {
    return JSON.stringify([...historyBySensor].map(([sn,map])=>[sn,[...map.values()]]));
}
function restoreHistory(json,now) {
    try {
        const data=JSON.parse(json);
        if (!Array.isArray(data)) return false;
        for(const pair of data.slice(-8)) {
            if (!Array.isArray(pair) || typeof pair[0]!=="string" ||
                !/^ST-[A-Z0-9]{4,20}$/.test(pair[0]) || !Array.isArray(pair[1])) continue;
            remember(pair[0],pair[1].slice(-3200),now);
        }
        historyDirty=false;
        return true;
    } catch (_) { return false; }
}
function limits(now) {
    const d=new Date(now*1000);
    d.setHours(0,0,0,0);
    const today=+d/1000;
    d.setDate(d.getDate()-1);
    return {today,yesterday:+d/1000};
}
// Temperature inputs and outputs are Celsius. Estimate over liquid water.
function dew(t,h) {
    if (!valid(t,-45,60) || !valid(h,0.01,100)) return null;
    const y=Math.log(h/100)+17.62*t/(243.12+t);
    return 243.12*y/(17.62-y);
}
function wet(t,h,p) {
    let lo=dew(t,h),hi=t;
    if (lo===null || lo < -45 || !valid(p,200,1150)) return null;
    const es=x=>6.112*Math.exp(17.62*x/(243.12+x));
    const vap=es(t)*h/100;
    for (let i=0;i<25;i++) {
        const mid=(lo+hi)/2;
        if(es(mid)-0.00066*(1+0.00115*mid)*p*(t-mid)>vap) hi=mid;
        else lo=mid;
    }
    return (lo+hi)/2;
}
function feels(t,h,wind) {
    if (!valid(t,-60,60)) return null;
    const f=t*1.8+32, mph=wind===null?null:wind*3600/1609.344;
    if(f<=50) {
        if (mph===null) return null;
        if (mph>3) {
            const a=mph**0.16;
            return (35.74+0.6215*f-35.75*a+0.4275*f*a-32)/1.8;
        }
    }
    if(f>=75 && h===null) return null;
    if(h!==null && (f+0.5*(f+61+(f-68)*1.2+h*0.094))/2>=80) {
        let a=-42.379+2.04901523*f+10.14333127*h-0.22475541*f*h-
          0.00683783*f*f-0.05481717*h*h+0.00122874*f*f*h+0.00085282*f*h*h-
          0.00000199*f*f*h*h;
        if(h<13 && f>=80 && f<=112) a-=(13-h)/4*Math.sqrt((17-Math.abs(f-95))/17);
        if(h>85 && f>=80 && f<=87) a+=(h-85)/10*(87-f)/5;
        return (a-32)/1.8;
    }
    return t;
}
function compass(d) {
    return d===null ? "–" : "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ")[Math.round(d/22.5)%16];
}
function details(a) {
    const m=(i,min,max)=>measurement(a[i],min,max);
    const t=m(7,-100,100), h=m(8,0,100), p=m(6,200,1150), avg=m(2,0,200);
    return {time:a[0],temp:t,humidity:h,pressure:p,wind:avg,gust:m(3,0,200),dir:m(4,0,360),
        dew:dew(t,h),wet:wet(t,h,p),feels:feels(t,h,avg),uv:m(10,0,99),solar:m(11,0,3000),
        lux:m(9,0,500000),rain:m(12,0,500),type:m(13,0,3),distance:m(14,0,500),
        strikes:Number.isInteger(a[15])?m(15,0,99999):null,interval:m(17,1,60)||1};
}
function total(rows,k,start,end,live) {
    let value=null, last=start, interval=60,partial=false, distance=null;
    const samples=[];
    for(const r of rows) {
        // Each field covers the preceding interval. A report at midnight belongs to yesterday.
        if(r.time<=start || r.time>end || r[k]===null) continue;
        interval=k==="rain" ? 60 : r.interval*60;
        if(r.time-last>interval+12 || (k==="rain" && r.interval>1) ||
           (k==="strikes" && r.time-interval<start-12)) partial=true;
        if (k==="strikes" && r.strikes>0) distance=r.distance;
        last=r.time;
        value=(value||0)+r[k];
        samples.push([r.time,value]);
    }
    if (end-last>(live?interval+12:12)) partial=true;
    return {value,partial,distance,samples};
}
function dashboard(now,opt,hours,problem,port) {
    const s=stations.get(selected), report=s && s.report;
    const base={name:(opt.names||{})[selected]||selected||"TempestBar",sn:selected,
        port, rows:readings(now,opt).rows, hours,age:report ? elapsed(now-report.time):"",
        state:problem?"UDP error":!selected?"Choose station":!report?"Waiting for data":
           now-report.time>Math.max(180,report.interval*150)||report.time-now>120?"Stale":"Live"};
    if (base.state!=="Live") return base;
    const hist=historyBySensor.get(selected);
    const raw=hist?[...hist.values()].filter(r=>r[0]<=report.time).sort((a,b)=>a[0]-b[0]):[];
    if (!raw.length || raw[raw.length-1][0]!==report.time) return {...base,state:"Waiting for data"};
    return buildDashboard(base,raw,now,opt);
}
function buildDashboard(base,raw,now,opt) {
    const data=raw.map(details), r=data[data.length-1];
    const {today,yesterday}=limits(now);
    const todayRain=total(data,"rain",today,now,true),prevRain=total(data,"rain",yesterday,today,false);
    const bolts=total(data,"strikes",now-3600,now,true);
    const lastHour=data.filter(v=>v.time>now-3600);
    const from=now-base.hours*3600, chart=data.filter(v=>v.time>=from);
    const c=!!opt.celsius,u=c?"°C":"°F", digits=opt.tenths?1:0;
    const speed=opt.wind||"mph", factor={"m/s":1,"km/h":3.6,"kt":3600/1852,"mph":3600/1609.344}[speed]||1;
    const num=(v,n=0,m=1)=>v===null?"–":(v*m).toFixed(n);
    const tmp=v=>v===null?"–":num(c?v:v*1.8+32,digits);
    const rain=v=>numberForRain(v,c);
    const dayNote=a=>a.value===null?"No reports":a.partial?"Partial coverage":"Recorded";
    const windDir=compass(r.dir);
    let trend="Station pressure";
    const before=data.find(x=>x.time>=r.time-10800 && x.time<=r.time-10200 && x.pressure!==null);
    if(before && r.pressure!==null) {
        const d=r.pressure-before.pressure;
        trend=(d>0.5?"Rising":d< -0.5?"Falling":"Steady")+" · 3h";
    }
    let sky="Station report",symbol="temp";
    if(r.type===2 || r.type===3) {sky=r.type===3?"Rain and hail":"Hail";symbol="rain";}
    else if(r.rain>0 || r.type===1) {sky="Rain";symbol="rain";}
    else if (r.lux!==null) {
        sky=r.lux>=10000?"Bright light":r.lux>100?"Daylight":"Low light";
        symbol=r.lux>100?"sun":"moon";
    } else if(r.rain===0) sky="Dry";
    const cards=[];
    function add(key,label,value,unit,note="",samples=null,start=from,end=now,gap=90*r.interval) {
        cards.push({key,label,value,unit:value==="–"?"":unit,note,
            samples:samples||chart.map(x=>[x.time,x[key]]),start,end,gap});
    }
    add("humidity","Humidity",num(r.humidity),"%");
    add("wind","Wind",num(r.wind,digits,factor),speed,windDir+" · Gust "+num(r.gust,digits,factor));
    add("pressure","Pressure",num(r.pressure,c?1:2,c?1:0.029529983),c?"hPa":"inHg",trend);
    add("dew","Dew point",tmp(r.dew),u,"Estimated");
    add("feels","Feels like",tmp(r.feels),u,"Estimated");
    add("uv","UV index",num(r.uv,1),"",r.uv===null?"":r.uv<3?"Low":r.uv<6?"Moderate":r.uv<8?"High":r.uv<11?"Very high":"Extreme");
    add("solar","Solar",num(r.solar),"W/m²");
    add("lux","Brightness",num(r.lux).replace(/\B(?=(\d{3})+(?!\d))/g,","),"lux");
    add("today","Rain today",rain(todayRain.value),c?"mm":"in",dayNote(todayRain),todayRain.samples,today,now,90);
    add("rain","Rain rate",rain(r.rain),c?"mm/min":"in/min","Previous minute");
    const boltNote=bolts.value===null?"No reports":(bolts.partial?"Partial":"")+
        (bolts.distance===null?"":(bolts.partial?" · ":"")+"Avg "+num(bolts.distance,0,c?1:0.621371)+(c?" km":" mi"));
    add("strikes","Lightning · 1h",num(bolts.value),bolts.value===1?"strike":"strikes",boltNote,
        lastHour.map(x=>[x.time,x.strikes]),now-3600,now);
    add("dir","Wind direction",windDir,"",r.dir===null?"":num(r.dir)+"°",[]);
    add("yesterday","Rain yesterday",rain(prevRain.value),c?"mm":"in",dayNote(prevRain),prevRain.samples,yesterday,today,90);
    add("wet","Wet bulb",tmp(r.wet),u,"Estimated");
    return {...base,temp:tmp(r.temp),unit:u,feels:tmp(r.feels),sky,symbol,cards,dir:r.dir,
        count:chart.length,interval:r.interval,gust:num(r.gust,digits,factor)+" "+speed};
}
