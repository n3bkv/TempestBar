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
