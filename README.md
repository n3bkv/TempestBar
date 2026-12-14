# TempestBar

![TempestBar menu bar mockup showing 72°F and an 11 mph gust](docs/menu-bar.png)

See the temperature and peak wind gust from your own Tempest weather station in the Mac menu bar. TempestBar listens to local broadcasts from your hub, so it works without internet access, a Tempest login or an API key.

**Have more than one station?** Leave every hub on UDP port 50222. Pick the outdoor sensor you want to follow and TempestBar remembers it. If that sensor goes offline, the app flags the reading as stale and keeps your selection.

**Version 1.1.0** · macOS 12 or later · Apple silicon and Intel

## Install

1. On GitHub, click **Code → Download ZIP**. Unzip the download and keep the folder intact.
2. Open Terminal. If the folder is in Downloads, run the command below. If you saved it elsewhere, type `bash` followed by a space, drag `Install.command` into Terminal and press Return.

   ```bash
   bash "$HOME/Downloads/TempestBar-main/Install.command"
   ```

3. If prompted, install [Apple’s free Command Line Tools](https://developer.apple.com/documentation/xcode/installing-the-command-line-tools/) and run the command again. The installer builds the app on your Mac, runs its checks and opens it from `~/Applications`.
4. Allow Local Network access and incoming connections if macOS asks.

The installer signs the app locally. The build is not notarized by Apple. No Homebrew, Python or Node installation is needed to run TempestBar.

## Choose your station

Click the wind icon in the menu bar and look under **Stations**. Match the outdoor sensor’s **ST-** serial number. Each entry also shows the hub’s **HB-** serial and the sender’s IP address when available. A checkmark identifies your selection.

Choose **Name selected station…** to give it a nickname like *Backyard*. You can switch stations at any time. The first full report may take a minute to arrive.

## Customize the display

Open **Display** and turn each item on or off independently. Changes take effect immediately and persist after you quit.

| Option | What appears in the menu bar |
| --- | --- |
| Show Logo | Wind icon |
| Show Temperature | **72°F** |
| Show Wind Gust | **G 11 mph** |

For temperature alone, turn off **Show Logo** and **Show Wind Gust**. If you turn off all three, click **…** to reopen the menu. The dropdown still shows all available readings.

Choose °F or °C and wind speeds in mph, km/h, m/s or knots. **Compact menu bar** shortens the example above to **72° G11**. You can also show one decimal place.

## What does the gust mean?

In the illustration above, **G 11 mph** means the highest three-second wind sample in the latest station report was 11 mph. Click the menu bar to see the report interval, observation age and average wind. A recent wind sample can appear separately in the dropdown.

TempestBar uses the gust from the [Tempest UDP observation](https://weatherflow.github.io/Tempest/api/udp/v171/) (`obs_st`). A new `rapid_wind` sample never overwrites that gust or makes an old temperature reading appear fresh.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| No stations | Connect the Mac and hub to the same broadcast network. Guest Wi-Fi, client isolation or separate VLANs can block discovery. Check **System Settings → Privacy & Security → Local Network** if available. |
| Waiting… | The chosen sensor has yet to send a full report. Verify its serial and reopen the menu after a minute. This version supports Tempest sensors only, excluding older AIR and SKY pairs. |
| Stale | Check the hub connection and Mac clock. One-minute reports expire after three minutes. For slower reports the timeout is the longer of three minutes or 2.5 report intervals. |
| A dash in one reading | The sensor omitted that measurement or reported an invalid value. A missing gust is different from calm wind. |
| UDP error | Check **Network** for the listening port. Run `lsof -nP -iUDP:50222` in Terminal to see whether another app has the port open. |

**Network → Restart listener** clears the readings and keeps the selected sensor. If another weather collector has exclusive use of port 50222 and forwards a copy of the original packets, choose its destination port under **Network → Set listening port…**.

## Restart, update or remove

- **Restart** by opening `~/Applications/TempestBar.app` in Finder or running `open ~/Applications/TempestBar.app` in Terminal.
- **Start at login** by adding the app to your Mac’s Login Items.
- **Update** by quitting TempestBar and repeating the installation steps. The installer backs up the previous app under `~/Library/Application Support/TempestBar/Backups` and preserves your preferences.
- **Roll back** by quitting the app, moving the new build out of `~/Applications` and restoring the backup there as `TempestBar.app`.
- **Remove** by quitting the app, removing its Login Item if you added one and moving the app to Trash. To clear saved preferences too, run `defaults delete local.tempestbar.mac` after quitting.

## Privacy

TempestBar receives local IPv4 UDP broadcasts. It keeps weather readings in memory and stores your selected serial, nicknames, listening port and display settings in local preferences. It sends no weather data to external services.

Please remove sensor serials and local IP addresses from screenshots and logs before posting a public issue.

## Developer checks

The installer runs `tests/check.js` in Apple’s JavaScriptCore and checks the menu bar text through the native bridge. The tests cover all eight display combinations in regular and compact mode.

An optional Linux test sends six simulated broadcasts from two sensors to the loopback broadcast address. It checks station selection, stale readings and switching between sensors. From the project root on an isolated Linux host with GCC, Node.js and UDP 50222 available, run the following commands.

```bash
gcc -std=gnu17 -Wall -Wextra tests/udp_loopback.c -o ./udp-check
./udp-check | node tests/loopback.js
```

The simulated tests passed on Linux. The macOS interface and live station behavior still need verification on a Mac.

---

TempestBar is an independent project unaffiliated with WeatherFlow or Tempest.

## Support This Project

If you find this useful, star ⭐ the repo! It helps others discover it.

---

## More Info

Blog: [https://hamradiohacks.blogspot.com](https://hamradiohacks.blogspot.com)

GitHub: [https://github.com/n3bkv](https://github.com/n3bkv)
