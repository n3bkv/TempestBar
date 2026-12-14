#import <Cocoa/Cocoa.h>
#import <JavaScriptCore/JavaScriptCore.h>
#include <string.h>
#include <stdio.h>
#include "udp.h"

static JSContext *engine(void) {
    JSContext *js = [[JSContext alloc] init];
    NSURL *file = [[NSBundle mainBundle] URLForResource:@"weather" withExtension:@"js"];
    NSString *src = file ? [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:NULL] : nil;
    if (!src) return nil;
    [js evaluateScript:src];
    if (js.exception || js[@"snapshot"].isUndefined) {
        NSLog(@"Weather module could not load: %@", js.exception);
        return nil;
    }
    return js;
}

@interface WeatherApp : NSObject <NSApplicationDelegate, NSMenuDelegate>
@property(strong) NSStatusItem *item;
@property(strong) NSImage *windImage;
@property(strong) NSMenu *menu;
@property(strong) JSContext *js;
@property(strong) NSUserDefaults *prefs;
@property(copy) NSString *problem;
@property(copy) NSDictionary *viewData;
@property int sock;
@property NSInteger port;
@property double lastAttempt;
@property NSUInteger packetCount;
@property BOOL menuOpen;
@property NSUInteger listedStations;
@end

@implementation WeatherApp
- (NSString *)sensor { return [self.prefs stringForKey:@"sensor"] ?: @""; }
- (NSDictionary *)options {
    return @{@"showLogo":@([self.prefs boolForKey:@"showLogo"]),
             @"showTemp":@([self.prefs boolForKey:@"showTemp"]),
             @"showGust":@([self.prefs boolForKey:@"showGust"]),
             @"celsius":@([self.prefs boolForKey:@"celsius"]),
             @"tenths":@([self.prefs boolForKey:@"tenths"]),
             @"compact":@([self.prefs boolForKey:@"compact"]),
             @"wind":[self.prefs stringForKey:@"wind"] ?: @"mph",
             @"names":[self.prefs dictionaryForKey:@"names"] ?: @{}};
}
- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    self.sock = -1;
    self.js = engine();
    if (!self.js) {
        NSAlert *alert = [NSAlert new];
        alert.messageText = @"TempestBar could not load its weather module.";
        alert.informativeText = @"Run Install.command again with the source folder beside it.";
        [alert runModal];
        [NSApp terminate:nil];
        return;
    }
    self.prefs = NSUserDefaults.standardUserDefaults;
    [self.prefs registerDefaults:@{@"showLogo":@YES, @"showTemp":@YES, @"showGust":@YES}];
    self.port = [self.prefs integerForKey:@"port"];
    if (self.port < 1024 || self.port > 65535) self.port = 50222;
    self.item = [NSStatusBar.systemStatusBar statusItemWithLength:NSVariableStatusItemLength];
    self.windImage = [NSImage imageWithSystemSymbolName:@"wind" accessibilityDescription:@"TempestBar"];
    self.item.button.font = [NSFont monospacedDigitSystemFontOfSize:13 weight:NSFontWeightMedium];
    self.menu = [[NSMenu alloc] initWithTitle:@"TempestBar"];
    self.menu.delegate = self;
    self.menu.autoenablesItems = NO;
    self.item.menu = self.menu;
    [self restart:nil];
    NSTimer *timer = [NSTimer timerWithTimeInterval:1.0 target:self selector:@selector(tick:) userInfo:nil repeats:YES];
    timer.tolerance = 0.2;
    [NSRunLoop.mainRunLoop addTimer:timer forMode:NSRunLoopCommonModes];
    [NSWorkspace.sharedWorkspace.notificationCenter addObserver:self selector:@selector(restart:)
                                                         name:NSWorkspaceDidWakeNotification object:nil];
}
- (void)applicationWillTerminate:(NSNotification *)note {
    if (self.sock >= 0) close(self.sock);
    [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:self];
}
- (void)listenNow {
    self.lastAttempt = NSDate.date.timeIntervalSince1970;
    self.sock = wx_open((unsigned short)self.port);
    self.problem = self.sock < 0 ? [NSString stringWithUTF8String:strerror(errno)] : nil;
}
- (void)restart:(id)sender {
    if (self.sock >= 0) close(self.sock);
    self.packetCount = 0;
    [self.js[@"resetWeather"] callWithArguments:@[self.sensor]];
    [self listenNow];
    [self tick:nil];
}
- (void)tick:(NSTimer *)timer {
    double now = NSDate.date.timeIntervalSince1970;
    if (self.sock < 0 && now - self.lastAttempt >= 10) [self listenNow];
    for (int i=0; i<64 && self.sock>=0; i++) {
        char buf[WX_PACKET_LIMIT+1], ip[INET_ADDRSTRLEN];
        ssize_t n = wx_read(self.sock, buf, ip);
        if (n < 0) {
            int code = errno;
            if (code == EAGAIN || code == EWOULDBLOCK || code == EINTR) break;
            close(self.sock);
            self.sock = -1;
            self.problem = [NSString stringWithUTF8String:strerror(code)];
            self.lastAttempt = now;
            break;
        }
        if (!n) continue;
        NSString *text = [[NSString alloc] initWithBytes:buf length:(NSUInteger)n encoding:NSUTF8StringEncoding];
        if (text && [[self.js[@"receive"] callWithArguments:@[text, [NSString stringWithUTF8String:ip], @(now)]] toBool])
            self.packetCount++;
    }
    self.viewData = [[self.js[@"snapshot"] callWithArguments:@[@(now),self.options,@(self.problem != nil)]] toDictionary];
    NSStatusBarButton *button = self.item.button;
    NSImage *logo = [self.viewData[@"logo"] boolValue] ? self.windImage : nil;
    NSString *title = self.viewData[@"title"] ?: @"Tempest";
    if (!logo && !title.length) title = @"…";
    if (button.image != logo) button.image = logo;
    NSCellImagePosition pos = !logo ? NSNoImage : (title.length ? NSImageLeft : NSImageOnly);
    if (button.imagePosition != pos) button.imagePosition = pos;
    if (![title isEqualToString:button.title]) button.title = title;
    NSArray *info = self.viewData[@"info"];
    button.toolTip = self.problem ?: [NSString stringWithFormat:@"%@\n%@", self.viewData[@"heading"], [info componentsJoinedByString:@"\n"]];
    if (self.menuOpen && !self.menu.highlightedItem && [self.viewData[@"rows"] count] > self.listedStations)
        [self menuNeedsUpdate:self.menu];
}

- (NSMenuItem *)row:(NSString *)label action:(SEL)action inMenu:(NSMenu *)menu {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:label action:action keyEquivalent:@""];
    item.enabled = action != NULL;
    item.target = self;
    [menu addItem:item];
    return item;
}
- (void)header:(NSString *)text {
    NSMenuItem *item = [self row:text action:NULL inMenu:self.menu];
    item.attributedTitle = [[NSAttributedString alloc] initWithString:text attributes:@{
        NSFontAttributeName:[NSFont boldSystemFontOfSize:12], NSForegroundColorAttributeName:NSColor.secondaryLabelColor}];
}
- (void)menuWillOpen:(NSMenu *)menu { self.menuOpen = YES; }
- (void)menuDidClose:(NSMenu *)menu { self.menuOpen = NO; }
- (void)menuNeedsUpdate:(NSMenu *)menu {
    [menu removeAllItems];
    [self header:self.viewData[@"heading"] ?: @"TempestBar"];
    if (self.problem) {
        [self row:[NSString stringWithFormat:@"UDP %ld   ·   %@", (long)self.port, self.problem] action:NULL inMenu:menu];
        [self row:@"Retrying every 10 seconds" action:NULL inMenu:menu];
    } else {
        for (NSString *line in self.viewData[@"info"]) [self row:line action:NULL inMenu:menu];
    }
    [menu addItem:NSMenuItem.separatorItem];
    [self header:@"Stations"];
    NSArray *rows = self.viewData[@"rows"];
    self.listedStations = rows.count;
    if (!rows.count) [self row:@"No sensors detected yet" action:NULL inMenu:menu];
    for (NSDictionary *station in rows) {
        NSMenuItem *item = [self row:station[@"label"] action:@selector(choose:) inMenu:menu];
        item.representedObject = station[@"sn"];
        if ([self.sensor isEqualToString:station[@"sn"]]) item.state = NSControlStateValueOn;
    }
    if (self.sensor.length) [self row:@"Name selected station…" action:@selector(renameStation:) inMenu:menu];
    [menu addItem:NSMenuItem.separatorItem];
    NSMenu *display = [[NSMenu alloc] initWithTitle:@"Display"];
    display.autoenablesItems = NO;
    NSMenuItem *displayItem = [self row:@"Display" action:NULL inMenu:menu];
    displayItem.enabled = YES;
    displayItem.submenu = display;
    NSDictionary *options = self.options;
    NSDictionary *switches = @{@"showLogo":@"Show Logo",
                               @"showTemp":@"Show Temperature",
                               @"showGust":@"Show Wind Gust"};
    for (NSString *key in @[@"showLogo",@"showTemp",@"showGust"]) {
        NSMenuItem *item = [self row:switches[key] action:@selector(changeDisplay:) inMenu:display];
        BOOL on = [options[key] boolValue];
        item.state = on ? NSControlStateValueOn : NSControlStateValueOff;
        item.representedObject = @[key, @(!on)];
    }
    for (NSString *key in @[@"celsius",@"wind",@"tenths",@"compact"]) {
        NSArray *values;
        NSArray *labels;
        if ([key isEqualToString:@"wind"]) {
            values = @[@"mph",@"km/h",@"m/s",@"kt"];
            labels = @[@"Miles per hour",@"Kilometers per hour",@"Meters per second",@"Knots"];
        } else if ([key isEqualToString:@"celsius"]) {
            values = @[@NO,@YES];
            labels = @[@"Fahrenheit (°F)",@"Celsius (°C)"];
        } else {
            values = @[@YES];
            labels = @[[key isEqualToString:@"tenths"] ? @"Show one decimal place" : @"Compact menu bar"];
        }
        if (display.numberOfItems && ![key isEqualToString:@"compact"]) [display addItem:NSMenuItem.separatorItem];
        for (NSUInteger i=0;i<values.count;i++) {
            NSMenuItem *item = [self row:labels[i] action:@selector(changeDisplay:) inMenu:display];
            BOOL on = [options[key] isEqual:values[i]];
            if (on) item.state = NSControlStateValueOn;
            item.representedObject = @[key, values.count == 1 ? @(!on) : values[i]];
        }
    }
    NSMenu *net = [[NSMenu alloc] initWithTitle:@"Network"];
    net.autoenablesItems = NO;
    NSMenuItem *network = [self row:@"Network" action:NULL inMenu:menu];
    network.enabled = YES;
    network.submenu = net;
    [self row:[NSString stringWithFormat:@"UDP %ld   ·   %lu sensor packets", (long)self.port, (unsigned long)self.packetCount] action:NULL inMenu:net];
    [self row:@"Set listening port…" action:@selector(setListeningPort:) inMenu:net];
    [self row:@"Restart listener" action:@selector(restart:) inMenu:net];
    [self row:@"Connection help…" action:@selector(helpNetwork:) inMenu:net];
    [menu addItem:NSMenuItem.separatorItem];
    [self row:@"Quit TempestBar" action:@selector(quit:) inMenu:menu].keyEquivalent = @"q";
}
- (void)choose:(NSMenuItem *)item {
    [self.prefs setObject:item.representedObject forKey:@"sensor"];
    [self.js[@"selectSensor"] callWithArguments:@[self.sensor]];
    [self tick:nil];
}
- (void)changeDisplay:(NSMenuItem *)item {
    NSArray *pair = item.representedObject;
    [self.prefs setObject:pair[1] forKey:pair[0]];
    [self tick:nil];
}
- (NSString *)ask:(NSString *)title detail:(NSString *)detail value:(NSString *)value {
    [NSApp activateIgnoringOtherApps:YES];
    NSAlert *a = [NSAlert new];
    a.messageText = title;
    a.informativeText = detail;
    [a addButtonWithTitle:@"Save"];
    [a addButtonWithTitle:@"Cancel"];
    NSTextField *field = [[NSTextField alloc] initWithFrame:NSMakeRect(0,0,290,24)];
    field.stringValue = value;
    a.accessoryView = field;
    a.window.initialFirstResponder = field;
    if ([a runModal] != NSAlertFirstButtonReturn) return nil;
    return [field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
}
- (void)renameStation:(id)sender {
    NSMutableDictionary *names = [self.options[@"names"] mutableCopy];
    NSString *name = [self ask:self.sensor detail:@"Enter a local name, such as Backyard. Leave blank to remove it."
                         value:names[self.sensor] ?: @""];
    if (!name) return;
    if (name.length > 30) name = [name substringWithRange:[name rangeOfComposedCharacterSequencesForRange:NSMakeRange(0,30)]];
    if (name.length) names[self.sensor] = name;
    else [names removeObjectForKey:self.sensor];
    [self.prefs setObject:names forKey:@"names"];
    [self tick:nil];
}
- (void)setListeningPort:(id)sender {
    NSString *entry = [self ask:@"UDP listening port" detail:@"Use 50222 for direct Tempest broadcasts. For a local relay, enter its destination port (1024 to 65535)."
                          value:@(self.port).stringValue];
    if (!entry) return;
    NSInteger port = entry.integerValue;
    if (port < 1024 || port > 65535 || ![entry isEqualToString:@(port).stringValue]) {
        NSAlert *a = [NSAlert new];
        a.messageText = @"Enter a number from 1024 to 65535.";
        [a runModal];
    } else if (port != self.port) {
        self.port = port;
        [self.prefs setInteger:port forKey:@"port"];
        [self restart:nil];
    }
}
- (void)helpNetwork:(id)sender {
    [NSApp activateIgnoringOtherApps:YES];
    NSAlert *a = [NSAlert new];
    a.messageText = @"Receiving Tempest data";
    a.informativeText = @"Allow TempestBar in System Settings → Privacy & Security → Local Network if listed. Check the Mac firewall and use the same broadcast network as the hub. Direct broadcasts use UDP 50222. If a collector has exclusive access, use a forwarded copy on another port.\n\nMatch the ST- sensor serial in the Stations list. A hub can report several sensors. Reopen the menu to refresh the list. Temperature and gust arrive in obs_st reports. Check the Mac clock if readings stay stale.";
    [a runModal];
}
- (void)quit:(id)sender { [NSApp terminate:nil]; }
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc == 3 && !strcmp(argv[1], "--self-test")) {
            JSContext *js = engine();
            NSString *src = [NSString stringWithContentsOfFile:[NSString stringWithUTF8String:argv[2]]
                                                      encoding:NSUTF8StringEncoding error:NULL];
            if (!js || !src) return 1;
            JSValue *outcome = [js evaluateScript:src];
            if (js.exception || ![[outcome toString] isEqualToString:@"OK"]) {
                NSLog(@"Test failed: %@", js.exception ?: outcome);
                return 1;
            }
            NSString *packet = @"{\"type\":\"obs_st\",\"serial_number\":\"ST-00000001\",\"obs\":[[1800000000,0,2,5,0,3,1010,20]]}";
            [js[@"resetWeather"] callWithArguments:@[@"ST-00000001"]];
            [js[@"receive"] callWithArguments:@[packet, @"127.0.0.1", @1800000000]];
            NSDictionary *settings = @{@"celsius":@NO, @"tenths":@NO, @"compact":@NO, @"wind":@"mph", @"names":@{}};
            NSDictionary *view = [[js[@"snapshot"] callWithArguments:@[@1800000000, settings]] toDictionary];
            if (![view[@"title"] isEqualToString:@"68°F  G 11 mph"] || [view[@"rows"] count] != 1) {
                NSLog(@"Native display check failed: %@", view);
                return 1;
            }
            NSDictionary *gustOnly = @{@"showLogo":@NO, @"showTemp":@NO, @"showGust":@YES};
            view = [[js[@"snapshot"] callWithArguments:@[@1800000000, gustOnly, @NO]] toDictionary];
            if (![view[@"title"] isEqualToString:@"G 11 mph"] || [view[@"logo"] boolValue]) {
                NSLog(@"Visibility check failed: %@", view);
                return 1;
            }
            puts("Weather and native display checks passed.");
            return 0;
        }
        NSApplication *app = NSApplication.sharedApplication;
        __attribute__((objc_precise_lifetime)) WeatherApp *delegate = [WeatherApp new];
        app.delegate = delegate;
        [app setActivationPolicy:NSApplicationActivationPolicyAccessory];
        [app run];
    }
    return 0;
}
