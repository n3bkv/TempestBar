# TempestBar

![TempestBar menu bar mockup showing 72°F and an 11 mph gust](docs/menu-bar.png)

See up to **four readings from your Tempest weather station** in the Mac menu bar. Choose from 18 measurements, arrange them in any order and click to open a 14-tile dashboard with local history.

**Version 1.2.0** · macOS 12 or later · Apple silicon and Intel · [MIT license](LICENSE)

[Download the source ZIP](https://github.com/n3bkv/TempestBar/archive/refs/heads/main.zip) · [Releases](https://github.com/n3bkv/TempestBar/releases) · [Report an issue](https://github.com/n3bkv/TempestBar/issues)

TempestBar listens for local broadcasts on UDP 50222. No internet connection, Tempest login or API key is needed to read your station. If several hubs share the same network, choose the outdoor sensor by its **ST-** serial number. TempestBar remembers that choice and flags stale reports if the sensor goes quiet.

## Install or upgrade

1. Quit TempestBar and any running copy of TempestBar Beta. In 1.2.0, right-click the menu bar item and choose **Quit TempestBar**.
2. Download the ZIP above or choose **Source code (zip)** on the release page. Unzip it in Downloads and keep the folder intact.
3. Open Terminal, type `bash` followed by a space, drag **Install.command** from Finder into Terminal and press Return. You can also use the command that matches your extracted folder.

   **Version 1.2.0 release ZIP**

   ```bash
   bash "$HOME/Downloads/TempestBar-1.2.0/Install.command"
   ```

   **Code → Download ZIP from main**

   ```bash
   bash "$HOME/Downloads/TempestBar-main/Install.command"
   ```

4. If prompted, install [Apple’s free Command Line Tools](https://developer.apple.com/documentation/xcode/installing-the-command-line-tools/) and repeat step 3. The installer builds the app, signs it locally, runs its checks and opens `~/Applications/TempestBar.app`. The app is not notarized by Apple.
5. Allow Local Network access and incoming connections if prompted. Right-click the menu bar item, find **Stations** and choose your **ST-** sensor. The hub serial and sender IP help identify it. The first full report may take a minute.

**Upgrading from 1.1.0?** Your station and saved preferences carry over. The installer backs up the old app under `~/Library/Application Support/TempestBar/Backups`.

**Coming from the beta?** On first launch, 1.2.0 fills missing preferences from the beta and imports its available observation history if the regular app has no history file. Existing regular settings take priority. The separate beta app stays in place. Remove its Login Item if you set one up.

## Choose your menu bar readings

Right-click the menu bar item and select **Menu Bar Readings…** or click **Menu bar** at the bottom of the dashboard.

1. Select up to four readings. If all four positions are full, click **×** to remove one.
2. Use **↑** and **↓** to move readings earlier or later in the left-to-right display.
3. Check the preview and click **Save**. The wind icon is optional and uses no reading slot. **Compact labels** saves space. **Restore defaults** brings back temperature and gust with the icon.

| Layout | Example |
| --- | --- |
| Temperature and gust | `72°F  G 15 mph` |
| Four readings | `72°F  W 5 mph  G 15 mph  48%` |
| Compact | `72°  W5  G15  48%` |
| Wind and direction | `NW  W5  Now6  G15` |

Hover over the menu bar for full names and units. With every reading and the icon turned off, click **…** to reopen the dashboard.

| Available readings | How to read them |
| --- | --- |
| Temperature, humidity, feels like, dew point and wet bulb | Degrees, %, FL, DP and WB. The last three are estimates. |
| Average wind, wind gust, latest wind and wind direction | W is the report average. G is the peak three-second sample. Now is a rapid wind sample that expires after 15 seconds. Compass points show where the wind comes from. |
| Pressure, UV index, solar radiation and brightness | Compact labels are P, UV, S and L. Pressure is measured at the station. |
| Rain today, rain yesterday, rain rate and lightning | Compact labels are R, Y, Rate and ⚡. Lightning counts strikes over the last hour. An asterisk marks a partial total. |
| Sensor voltage | Outdoor sensor battery voltage in volts. |

Under **Display**, choose °F or °C, wind units and decimal precision. Celsius also switches pressure, rain and lightning distance to hPa, mm and km. Wind speed can use mph, km/h, m/s or knots independently.

## Explore the dashboard

<img align="right" width="285" src="docs/dashboard.png" alt="TempestBar dashboard with simulated readings and six-hour trend charts">

**Click** the menu bar item to open the dashboard. Choose **1h**, **6h** or **24h** to change the trend window. Scroll through the cards on smaller screens. Click outside the panel to close it.

**Right-click** or click the gear for station selection, nicknames, display options and network settings. Choose **Preview sample dashboard** to try the charts immediately. **Exit preview** returns to your station. Sample data stays out of your live menu bar and history.

The panel refreshes about every five seconds. The circular arrow checks for pending broadcasts. Your hub controls the reporting interval.

### Understanding the charts

- **Light and precipitation** drive the header. A sun symbol indicates bright conditions. The sensor does not report cloud cover.
- **Pressure** can differ from a nearby station adjusted to sea level. The trend appears when there is roughly three hours of data.
- **Rain** follows your Mac’s local calendar. Today and yesterday use separate day boundaries. Rain rate shows the previous minute.
- **Lightning** uses a fixed one-hour window. The distance is the average from the latest report with strikes in that window.
- **Partial** means reports are missing and the total may be low. A dash means a reading is unavailable. Each chart uses its own vertical scale.

<br clear="right">

## Troubleshooting

| What you see | What to check |
| --- | --- |
| No sensors | Put the Mac and hub on the same broadcast network. Check Local Network permissions, firewall settings, guest Wi-Fi isolation and VLAN boundaries. Leave all hubs on UDP 50222. |
| Waiting… | Verify the selected serial and allow a full report interval. This version supports Tempest sensors only. |
| Stale | Check the hub connection and Mac clock. One-minute reports expire after three minutes. Slower reports expire after the longer of three minutes or 2.5 report intervals. |
| UDP error | Run `lsof -nP -iUDP:50222` to check for another listener. If a collector has exclusive access and forwards packets, select its destination under **Network → Set listening port…**. |
| Only a dot or gaps in a chart | Give the app time to collect observations. Missed reports during sleep or network outages leave gaps. |

**Network → Restart listener** clears current readings and preserves history and your sensor selection. To restart the app, run `open "$HOME/Applications/TempestBar.app"`. To start it automatically, add it to Login Items.

## Privacy and removal

The app listens locally and sends no weather data to external services. It stores preferences locally and keeps about 50 hours of one-minute observations per sensor for up to eight sensors in `~/Library/Application Support/TempestBar/observations.json`. The file contains sensor serials. Please redact serials and local IP addresses before sharing logs or screenshots.

To roll back, quit the app, move the new build out of Applications and restore the dated backup as `TempestBar.app`. To uninstall, quit, remove its Login Item and move the app to Trash. To remove history and backups too, review and remove the TempestBar support folder. To clear preferences, run `defaults delete local.tempestbar.mac` after quitting.

## Developer checks

The installer runs JavaScriptCore tests and a native bridge check before replacing the installed app. An optional Linux test sends simulated reports from two stations to the loopback broadcast address. From the project root on an isolated machine with GCC, Node.js and UDP 50222 free, run the following commands.

```bash
gcc -std=gnu17 -Wall -Wextra tests/udp_loopback.c -o ./udp-check
./udp-check | node tests/loopback.js
```

The simulated checks passed on Linux. Native macOS operation and live hub reception still need verification on a Mac.

[Tempest UDP reference](https://weatherflow.github.io/Tempest/api/udp/v171/) · [Heat index](https://www.weather.gov/ctp/heat) · [Wind chill](https://www.weather.gov/safety/cold-faqs) · [Humidity formulas](https://www.weather.gov/media/epz/mesonet/CWOP-WMO8.pdf#page=119)

TempestBar is an independent project unaffiliated with WeatherFlow or Tempest.

## Support This Project

If you find this useful, star ⭐ the repo! It helps others discover it.

---

## More Info

Blog: [https://hamradiohacks.blogspot.com](https://hamradiohacks.blogspot.com)

GitHub: [https://github.com/n3bkv](https://github.com/n3bkv)
