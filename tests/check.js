// Works in the app's JavaScriptCore or after weather.js in Node.
(function () {
    const A = "ST-00000021", B = "ST-00000022", now = 1800000000;
    const ip = "192.0.2.11";
    function check(value, reason) { if (!value) throw new Error(reason); }
    function send(sn, temp, gust, timestamp = now, interval = 1, addr = ip) {
        return receive(JSON.stringify({type:"obs_st",serial_number:sn,hub_sn:"HB-00000001",
           obs:[[timestamp,0,2,gust,180,3,1012,temp,47,0,0,0,0,0,0,0,2.5,interval]]}), addr, now);
    }
    function view(options={}, timestamp=now) { return snapshot(timestamp,options); }
    resetWeather("");
    check(!receive("broken json", ip, now), "malformed data");
    check(!receive('{"type":"obs_st","serial_number":"ST-12345678","obs":[[]]}',ip,now), "short row");
    check(!send("SK-00000000",20,12), "wrong device family");
    check(send(A,20,5) && send(B,30,9), "discovery");
    check(view().title === "Choose station" && view().rows.length === 2, "no implicit choice");
    selectSensor(A);
    check(view().title === "68°F  G 11 mph" && view().logo, "original display defaults");
    for (const compact of [true,false]) {
        for (let mask=0; mask<8; ++mask) {
            const opts = {showLogo:!!(mask & 4), showTemp:!!(mask & 2), showGust:!!(mask & 1), compact};
            const titles = compact ? ["…","G11","68°","68°  G11","","G11","68°","68°  G11"] :
                ["…","G 11 mph","68°F","68°F  G 11 mph","","G 11 mph","68°F","68°F  G 11 mph"];
            const current = view(opts);
            check(current.title === titles[mask] && current.logo === opts.showLogo, "layout " + mask + " compact=" + compact);
            check(current.info.join("|") === view().info.join("|"), "dropdown retains full observations");
            check(view(opts,now+181).title === (mask%4 ? "Stale" : titles[mask]), "stale visibility");
            check(snapshot(now,opts,true).title === (mask%4 ? "UDP error" : titles[mask]), "network visibility");
        }
    }
    check(view({showTemp:false,wind:"kt",tenths:true}).title === "G 9.7 kt", "wind only, knots");
    check(view({showGust:false,celsius:true,tenths:true}).title === "20.0°C", "temperature only, Celsius");
    check(view({wind:"km/h",celsius:true}).title === "20°C  G 18 km/h", "metric units");
    check(view({wind:"m/s",compact:true}).title === "68°  G5", "compact");
    check(view({wind:"kt",tenths:true}).title === "68.0°F  G 9.7 kt", "knots");
    send(B,-12,32,now+1);
    check(view().title === "68°F  G 11 mph", "same hub and IP, other serial");
    receive(JSON.stringify({type:"rapid_wind",serial_number:A,ob:[now,24,175]}),ip,now);
    check(view().title === "68°F  G 11 mph" && view().info.some(x=>x.includes("54 mph")), "sample is separate");
    selectSensor(B);
    check(view().title === "10°F  G 72 mph", "switch");
    selectSensor(A);
    send(A,11,8,now-40);
    check(view().title === "68°F  G 11 mph", "out of order");
    send(A,23,0,now+1,1,"192.0.2.99");
    check(view().title === "73°F  G 0 mph" && view().rows[0].label.includes(".99"), "changed IP and calm");
    check(view({names:{[A]:"Patio"}}).heading.startsWith("Patio"), "alias");
    check(view({},now+182).title === "Stale", "expired");
    receive(JSON.stringify({type:"rapid_wind",serial_number:A,ob:[now+200,13,180]}),ip,now+200);
    check(view({},now+200).title === "Stale", "new rapid wind does not renew report");
    resetWeather(A);
    send(B,18,6);
    check(view().title === "Waiting…", "no fallback on relaunch");
    send(A,null,2,now,5);
    check(view({},now+300).title === "–°F  G 4 mph", "missing temperature and long interval");
    send(A,0,null,now+1);
    check(view().title === "32°F  G – mph","missing gust is not calm");
    check(!send(A,999,-1,now+2) && !send(A,2,13,now+400), "bad report and future timestamp");
    resetWeather(A);
    receive(JSON.stringify({type:"obs_st",serial_number:A,obs:[[now,0,1,4,0,3,1000,22],[now-60,0,1,9,0,3,1000,0]]}),ip,now);
    check(view().title === "72°F  G 9 mph","newest row");
    for (let k=1000;k<1100;k++) send("ST-"+k,1,1);
    check(view().rows.length === 64 && view().title === "72°F  G 9 mph", "bounded discovery");
    resetWeather("");
    return "OK";
})();

(function(){
    function check(ok,name){if(!ok)throw Error("Dashboard failed: "+name);}
    const sn="ST-00000091", alt="ST-00000092";
    const midnight=+new Date(2026,11,14)/1000,now=midnight+180;
    function row(time,rain,strikes,t=30) {
        return [time,0,2,5,339,3,1017.9,t,73,17425,2,146,rain,0,34,strikes,2.5,1];
    }
    function send(sensor,obs,clock=now){
        return receive(JSON.stringify({serial_number:sensor,type:"obs_st",obs}),"192.0.2.11",clock);
    }
    function read(clock=now,opts={}){return dashboard(clock,opts,6,false,50222);}
    function field(d,key){return d.cards.find(c=>c.key===key);}
    resetWeather(sn);
    historyBySensor.clear();
    send(alt,[row(now,123,24,10)]);
    check(read().state==="Waiting for data","independent sensors");
    const a=row(midnight,25.4,2),b=row(midnight+60,2.54,1),c=row(now,0,4);
    send(sn,[c,a,b]);send(sn,[b,c]);
    const d=read();
    check(d.cards.length===14 && d.temp==="86" && d.feels==="96","header and tiles");
    check(field(d,"yesterday").value==="1.00","midnight report goes to prior day");
    check(field(d,"today").value==="0.10" && field(d,"today").note==="Partial coverage","partial rain and dedup");
    check(field(d,"dir").value==="NNW" && field(d,"pressure").value==="30.06","direction and pressure");
    check(field(d,"strikes").value==="7" && field(d,"strikes").note.startsWith("Partial"),"strike total");
    check(field(d,"dew").value==="76" && field(d,"wet").value==="79","dew and wet bulb");
    check(Math.abs(wet(20,100,1013)-20)<1e-4 && Math.abs(dew(20,100)-20)<1e-4,"saturated air");
    check(wet(20,50,null)===null && dew(20,0)===null && feels(-5,55,8)<-5,"limits and wind chill");
    check(field(read(now,{celsius:true,wind:"km/h"}),"wind").value==="7","metric speed");
    check(read(now+181).state==="Stale" && !read(now+181).cards,"no stale data displayed");
    check(dashboard(now,{},1,true,50222).state==="UDP error","listener fault");
    send(sn,[row(midnight+120,0,0)]);
    check(field(read(),"today").note==="Recorded","backfill");
    const dumped=historyJSON();
    resetWeather(sn);historyBySensor.clear();
    check(restoreHistory(dumped,now) && read().state==="Waiting for data","cache does not imply live data");
    send(sn,[c]);
    check(field(read(),"today").value==="0.10","restart");
    const injected=JSON.parse(panelJSON(now,{names:{[sn]:"<img src=x />"}},1,false,50222,false));
    check(!injected.top.includes("<img") && injected.top.includes("&lt;img"),"escaped nickname");
    check(JSON.parse(panelJSON(now,{},6,false,50222,true)).mode===true && historyJSON()===dumped,"sample data isolated");
    const later=now+3600;
    send(sn,[row(later,0,0)],later);
    check(field(read(later),"strikes").value==="0","one-hour expiry");
    const r=row(later+60,0,0);r[8]=r[12]=r[10]=r[15]=null;
    send(sn,[r],later+60);
    const absent=read(later+60);
    for (const key of ["dew","wet","humidity","uv","rain"])check(field(absent,key).value==="–","null "+key);
    resetWeather("");historyBySensor.clear();historyDirty=false;
    return "OK";
})();

(function(){
    function check(ok,msg){ if(!ok)throw Error("Menu bar: "+msg); }
    const sn="ST-00000091", alt="ST-00000092", now=+new Date(2026,11,14,12,10)/1000;
    const packet=(sensor,temp,humidity)=>JSON.stringify({type:"obs_st",serial_number:sensor,
        obs:[[now-86400,0,2,4,301,3,1004,18,61,500,1,88,5.08,1,30,4,2.31,1],
        [now,0,2,5,339,3,1017.9,temp,humidity,17425,2,146,2.54,1,34,7,2.5,1]]});
    const show=(barFields,extra={},when=now)=>snapshot(when,{barFields,...extra});
    const incoming=()=>receive(JSON.stringify({type:"rapid_wind",serial_number:sn,ob:[now,3,31]}),"192.0.2.12",now);
    resetWeather(sn);historyBySensor.clear();
    receive(packet(sn,30,73),"192.0.2.12",now);incoming();
    receive(packet(alt,12,25),"192.0.2.12",now);
    const four=["temp","wind","gust","humidity"];
    check(show(four).title==="86°F  W 4 mph  G 11 mph  73%","ordered four");
    check(show(four,{compact:true}).title==="86°  W4  G11  73%","compact four");
    check(show(four,{celsius:true,wind:"km/h",tenths:true}).title==="30.0°C  W 7.2 km/h  G 18.0 km/h  73.0%","metric");
    check(show(["dir","wind","rapid","gust"]).title==="NNW  W 4 mph  Now 7 mph  G 11 mph","wind types");
    check(show(["rapid","gust"],{},now+16).title==="Now – mph  G 11 mph","rapid expiry");
    check(show(["today","yesterday","rain","strikes"]).title==="Rain 0.10* in  Yday 0.20* in  0.10 in/min  ⚡ 7*/h","partial totals");
    check(show(["feels","wet","dew","pressure"]).title==="FL 96°F  WB 79°F  DP 76°F  30.06 inHg","estimates");
    check(show(["uv","solar","lux","battery"]).title==="UV 2.0  146 W/m²  17425 lux  2.50 V","light and battery");
    check(show(["humidity","temp","humidity","wind","gust","dir"]).title==="73%  86°F  W 4 mph  G 11 mph","cap and uniqueness");
    check(show(["toString","__proto__","temp"]).title==="86°F","unknown fields");
    check(show([]).title==="" && show([],{showLogo:false}).title==="…","fallback");
    check(show(["temp"],{showTemp:false}).title==="86°F","selection overrides old switches");
    check(show(four,{},now+181).title==="Stale","stale values");
    check(snapshot(now,{barFields:four},true).title==="UDP error","network error");
    const input=fields=>"save:"+JSON.stringify({barFields:fields,showLogo:false,compact:true});
    const conf=savedBarSettings(input(four));
    check(snapshot(now,conf).title==="86°  W4  G11  73%" && !conf.showLogo,"settings round trip");
    for(const bad of [["wind","wind"],["bad"],["__proto__"],[...four,"dir"],["temp",null]])check(savedBarSettings(input(bad))===null,"reject invalid choices");
    check(savedBarSettings("save:{")===null,"bad JSON");
    check(savedBarSettings(input([])).barFields.length===0,"empty selection");
    const model=JSON.parse(panelJSON(now,conf,6,false,50222,false,true)).editor;
    check(model.values.length===18 && model.keys.join()===four.join() && !model.sample,"editor with live data");
    for(const v of model.values){
        check(show([v.key],{showLogo:false}).title===v.normal && show([v.key],{compact:true}).title===v.compact,"preview parity "+v.key);
        check(!/NaN|undefined|–/.test(v.normal),"unusable live field "+v.key);
    }
    selectSensor(alt);
    check(show(["humidity","temp"]).title==="25%  54°F","switch sensor");
    resetWeather(sn);historyBySensor.clear();
    check(show(four).title==="Waiting…" && editorData(now,{}).sample,"no sample leakage");
    incoming();
    check(show(["rapid"]).title==="Now 7 mph","fresh rapid wind before report");
    const miss=JSON.parse(packet(sn,null,43));miss.obs[1][3]=null;miss.obs[1][10]=null;
    receive(JSON.stringify(miss),"192.0.2.12",now);
    check(show(["humidity","temp","gust","uv"]).title==="43%  –°F  G – mph  UV –","partial station reading");
    resetWeather("");historyBySensor.clear();historyDirty=false;barTotalsCache=null;
    return "OK";
})();
