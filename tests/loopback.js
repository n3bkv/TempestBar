// Run from the top-level source folder with Node. See README.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync("source/weather.js", "utf8"),ctx);
vm.runInContext(fs.readFileSync("source/panel.js","utf8"),ctx);
assert.strictEqual(vm.runInContext(fs.readFileSync("tests/check.js","utf8"),ctx),"OK");
const reports = fs.readFileSync(0, "utf8").trim().split("\n");
assert.strictEqual(reports.length,6);
ctx.resetWeather("ST-00000001");
reports.forEach((line,i) => {
    const now = 1800000000+i*60, split = line.indexOf(" ");
    const ip = line.slice(0,split);
    assert(ip.startsWith("127."));
    assert(ctx.receive(line.slice(split+1), ip, now));
    const s = ctx.snapshot(now,{});
    assert.strictEqual(s.title, i<2 ? "68°F  G 7 mph" : "72°F  G 11 mph");
    console.log("UDP 50222",JSON.parse(line.slice(split+1)).serial_number,"=>",s.title);
});
assert.strictEqual(ctx.snapshot(1800000301,{}).title,"Stale");
ctx.selectSensor("ST-00000002");
assert.strictEqual(ctx.snapshot(1800000301,{}).title,"104°F  G 67 mph");
console.log("Passed basic checks, six loopback broadcasts, stale timeout and sensor switch.");
